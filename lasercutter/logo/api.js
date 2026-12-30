// The studio, its stock planner and the CLI use the same source contours.
import './core/model.js';
import './core/defaults.js';
import './core/fabrication.js';

const { LogoModel, WorkshopDefaults, BaseHardware, FabricationGeometry } = /** @type {any} */ (globalThis);

export function initialState(logo = 'rp') {
  const preset =
    logo === 'rp'
      ? WorkshopDefaults.state
      : { logo, width: 167.894204, hexSize: 18.0975, concept: 'custom', baseType: 'beech' };
  return {
    ...LogoModel.defaults,
    ...BaseHardware.defaults,
    ...LogoModel.webDefaults(preset.width, preset.web ?? LogoModel.defaults.web),
    ...structuredClone(preset),
  };
}

function design(request) {
  if (
    !request ||
    typeof request !== 'object' ||
    (request.includeMetal !== undefined && typeof request.includeMetal !== 'boolean') ||
    Object.keys(request).some((k) => !['logo', 'setup', 'includeMetal'].includes(k))
  )
    return null;
  if ('setup' in request) {
    const { format, version, state } = request.setup ?? {};
    if (
      'logo' in request ||
      format !== 'logo-workshop-setup' ||
      version !== 1 ||
      !['rp', 'motrpac'].includes(state?.logo) ||
      !(Number.isFinite(state.width) && state.width > 0)
    )
      return null;
    return structuredClone(state);
  }
  return ['rp', 'motrpac'].includes(request.logo) ? initialState(request.logo) : null;
}

/** @param {({logo:'rp'|'motrpac'} | {setup:object}) & {includeMetal?:boolean}} request */
export function submit(request) {
  const state = design(request);
  if (!state) {
    throw Object.assign(
      new Error('Supply logo "rp" or "motrpac", or a saved setup, and optionally a boolean includeMetal.'),
      { code: 'invalid_request' },
    );
  }
  try {
    const result = FabricationGeometry.extract(state, {
      includeMetal: request.includeMetal ?? true,
      includeShims: false,
    });
    if (!result.valid) throw new Error(result.errors.join(' '));
    return result;
  } catch (cause) {
    throw Object.assign(new Error(cause.message, { cause }), { code: 'invalid_design' });
  }
}
