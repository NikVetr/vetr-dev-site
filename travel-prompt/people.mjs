import {
  modes,
  tastes,
  preferenceLevels,
  traveler
} from './core/catalog.mjs';
import { readTraveler } from './core/prompt.mjs';
import { radioChoices } from './controls.mjs';

const storeKey = 'vetr:travel-prompt:profiles:1';
const personalFields = {
  food: {
    preferences: 'Food and drink preferences', key: 'foodNotes',
    label: 'Usual likes, dislikes or favorite examples', example: 'e.g. Citrus beers, little bitterness'
  },
  lodging: {
    preferences: 'Lodging preferences', key: 'stayNeeds',
    label: 'Required for the stay', example: 'e.g. In-room refrigerator, ground-floor room'
  },
  outing: {
    preferences: 'Outing interests', key: 'outingNotes',
    label: 'Other outing interests', example: 'e.g. Architecture, small groups'
  }
};
function defaultProfile() {
  return { party: 'solo', ordering: 'separate', people: [traveler('Me')] };
}
function readProfile(raw) {
  if (
    !raw ||
    !['solo', 'group'].includes(raw.party) ||
    !['separate', 'shared'].includes(raw.ordering) ||
    !Array.isArray(raw.people) ||
    !raw.people.length ||
    (raw.party === 'group' && raw.people.length < 2)
  )
    throw new Error('Invalid traveler profile.');
  return { party: raw.party, ordering: raw.ordering, people: raw.people.map(readTraveler) };
}
function btn(text, action, label = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', action);
  return b;
}
function textField(label, person, key, placeholder, update) {
  const wrap = document.createElement('label');
  wrap.textContent = label;
  const input = document.createElement('input');
  input.value = person[key];
  input.placeholder = placeholder;
  input.addEventListener('input', () => {
    person[key] = input.value;
    update();
  });
  wrap.append(input);
  return wrap;
}
function dietChoices(label, person, index, key, options, update) {
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = label;
  const buttons = document.createElement('div');
  buttons.className = 'choices';
  radioChoices(buttons, key + '-' + index, options, person[key], value => {
    person[key] = value;
    update();
  });
  group.append(legend, buttons);
  return group;
}
function details(title) {
  const section = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = title;
  const content = document.createElement('div');
  content.className = 'extra';
  section.append(summary, content);
  return { section, content };
}
function preferences(person, domain, update) {
  const { section, content } = details(personalFields[domain].preferences);
  const grid = document.createElement('div');
  for (const [key, taste] of Object.entries(tastes)) {
    if (taste.group !== domain) continue;
    const row = document.createElement('label');
    row.className = 'preference-row';
    const title = document.createElement('span');
    title.textContent = taste.label;
    title.className = 'taste-name';
    const rating = document.createElement('span');
    rating.className = 'preference-value';
    rating.setAttribute('aria-hidden', 'true');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '-2';
    slider.max = '2';
    slider.step = '1';
    slider.setAttribute('list', 'preference-steps');
    slider.setAttribute('aria-label', taste.label);
    slider.value = String(person.preferences[key] || 0);
    function showLevel() {
      const description = preferenceLevels[slider.valueAsNumber + 2];
      rating.textContent = description;
      slider.setAttribute('aria-valuetext', description);
    }
    slider.addEventListener('input', () => {
      if (slider.valueAsNumber) person.preferences[key] = slider.valueAsNumber;
      else delete person.preferences[key];
      showLevel();
      update();
    });
    showLevel();
    title.append(rating);
    row.append(title, slider);
    grid.append(row);
  }
  content.append(grid);
  return section;
}

export function setupPeople(update) {
  const byId = (id) => document.getElementById(id);
  const list = byId('travelers'),
    saved = byId('saved-list'),
    profileDialog = /** @type {HTMLDialogElement} */ (byId('profiles'));
  const nameInput = /** @type {HTMLInputElement} */ (byId('profile-name')),
    status = byId('profile-status');
  const shareDishes = /** @type {HTMLInputElement} */ (byId('share-dishes'));
  let storage = { active: '', entries: [] };
  let storageIssue = '';
  try {
    const encoded = localStorage.getItem(storeKey);
    if (encoded) {
      const raw = JSON.parse(encoded);
      if (!raw || !Array.isArray(raw.entries) || typeof raw.active !== 'string') throw new Error();
      storage = {
        active: raw.active,
        entries: raw.entries.map((entry) => {
          if (typeof entry?.name !== 'string' || !entry.name) throw new Error();
          return { name: entry.name, profile: readProfile(entry.profile) };
        })
      };
    }
  } catch {
    storageIssue = 'Saved profiles could not be loaded on this device.';
  }
  let current = readProfile(
    structuredClone(
      storage.entries.find((x) => x.name === storage.active)?.profile || defaultProfile()
    )
  );
  let mode = 'restaurant';
  const setStorage = (next) => {
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
      storage = next;
      storageIssue = '';
      return true;
    } catch {
      status.textContent =
        'Could not save on this device. Your current request is still available.';
      return false;
    }
  };
  function render() {
    const group = current.party === 'group',
      domain = modes[mode].group;
    document
      .querySelectorAll('[data-party]')
      .forEach((b) =>
        b.setAttribute('aria-pressed', String(b.getAttribute('data-party') === current.party))
      );
    shareDishes.checked = current.ordering === 'shared';
    byId('ordering-field').hidden = !group || domain !== 'food';
    byId('add-person').hidden = !group;
    list.replaceChildren();
    current.people.slice(0, group ? current.people.length : 1).forEach((p, index) => {
      const section = document.createElement('div');
      section.className = 'travel-person';
      if (group) {
        const head = document.createElement('div');
        head.className = 'person-top';
        head.append(textField('Traveler ' + (index + 1), p, 'name', 'Name or nickname', update));
        if (current.people.length > 2)
          head.append(
            btn(
              'Remove',
              () => {
                current.people.splice(index, 1);
                render();
                update();
                // Focus the traveler who took this place, or the new last one.
                const people = list.querySelectorAll('.travel-person');
                people[Math.min(index, people.length - 1)].querySelector('input')?.focus();
              },
              'Remove traveler ' + (index + 1)
            )
          );
        section.append(head);
      }
      const fields = document.createElement('div');
      fields.className = 'person-fields';
      if (domain === 'food') {
        const pair = document.createElement('div');
        pair.className = 'pair';
        const diet = textField(
          'Dietary requirements',
          p,
          'diet',
          'e.g. Vegan, halal, kosher',
          update
        );
        pair.append(
          diet,
          textField(
            'Allergies & cross-contact',
            p,
            'allergies',
            'e.g. Peanuts, including shared fryers',
            update
          )
        );
        fields.append(pair);
        const venue = document.createElement('div');
        venue.className = 'person-fields';
        venue.append(
          dietChoices('Venue for this diet', p, index, 'venue', [
            { value: 'any', label: 'Any suitable venue' },
            { value: 'prefer', label: 'Prefer dedicated' },
            { value: 'required', label: 'Require dedicated' }
          ], update),
          dietChoices('Dish modifications', p, index, 'substitutions', [
            { value: 'ask', label: 'Confirm with staff' },
            { value: 'fine', label: 'Allow substitutions' },
            { value: 'listed', label: 'As listed only' }
          ], update)
        );
        const syncVenue = () => {
          venue.hidden = !p.diet.trim();
        };
        diet.querySelector('input').setAttribute('list', 'diets');
        diet.querySelector('input').addEventListener('input', syncVenue);
        syncVenue();
        fields.append(venue);
      }
      const access = details(
        domain === 'lodging' ? 'Access and required amenities' : 'Access and personal notes'
      );
      const note = personalFields[domain];
      access.content.append(
        textField('Accessibility requirements', p, 'access', 'e.g. Step-free access', update),
        textField(note.label, p, note.key, note.example, update)
      );
      fields.append(access.section, preferences(p, domain, update));
      section.append(fields);
      list.append(section);
    });
  }
  function snapshot() {
    const people = current.party === 'solo' ? current.people.slice(0, 1) : current.people;
    return structuredClone({ ...current, people });
  }
  function showSaved() {
    saved.replaceChildren();
    for (const entry of storage.entries) {
      const row = document.createElement('div');
      row.className = 'profile-row';
      const title = document.createElement('span');
      title.textContent = entry.name;
      if (entry.name === storage.active) {
        title.className = 'profile-active';
        title.title = 'Loaded by default on this device';
      }
      row.append(
        title,
        btn(
          'Use',
          () => {
            current = readProfile(structuredClone(entry.profile));
            render();
            update();
            if (setStorage({ ...storage, active: entry.name })) profileDialog.close();
          },
          'Use profile ' + entry.name
        ),
        btn(
          'Update',
          () => {
            const entries = storage.entries.map((e) =>
              e.name === entry.name ? { name: entry.name, profile: snapshot() } : e
            );
            if (setStorage({ entries, active: entry.name })) {
              showSaved();
              status.textContent = 'Updated ' + entry.name + ' from the current travelers.';
              focusAction('Update profile ' + entry.name);
            }
          },
          'Update profile ' + entry.name
        ),
        btn(
          'Delete',
          () => {
            const index = storage.entries.indexOf(entry),
              wasActive = storage.active === entry.name;
            const entries = storage.entries.filter((i) => i.name !== entry.name);
            if (setStorage({ entries, active: wasActive ? '' : storage.active })) {
              showSaved();
              offerUndo(entry, index, wasActive);
            }
          },
          'Delete profile ' + entry.name
        )
      );
      saved.append(row);
    }
  }
  /** Focuses a saved-profile button by its accessible name once the list is rebuilt. @param {string} label */
  const focusAction = (label) =>
    [...saved.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label)?.focus();
  // A deleted profile can be put back from the status line until the next message replaces it.
  function offerUndo(entry, index, wasActive) {
    const undo = btn(
      'Undo',
      () => {
        const entries = storage.entries.slice();
        entries.splice(index, 0, entry);
        if (setStorage({ entries, active: wasActive ? entry.name : storage.active })) {
          showSaved();
          status.textContent = 'Restored ' + entry.name + '.';
          focusAction('Use profile ' + entry.name);
        }
      },
      'Undo deleting ' + entry.name
    );
    status.replaceChildren('Deleted ' + entry.name + '. ', undo);
    undo.focus();
  }
  byId('open-profiles').addEventListener('click', () => {
    showSaved();
    status.textContent = storageIssue;
    nameInput.value = '';
    profileDialog.showModal();
  });
  byId('save-profile').addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (!name) {
      status.textContent = 'Give this profile a name.';
      nameInput.focus();
      return;
    }
    if (storage.entries.some((e) => e.name === name)) {
      status.textContent =
        'That name is in use. Choose another name or use Update beside the existing profile.';
      return;
    }
    const entries = [...storage.entries, { name, profile: snapshot() }];
    if (setStorage({ active: name, entries })) {
      showSaved();
      status.textContent = 'Saved ' + name + '. It will load on your next visit.';
    }
  });
  document.querySelectorAll('[data-party]').forEach((b) =>
    b.addEventListener('click', () => {
      current.party = b.getAttribute('data-party');
      if (current.party === 'group' && current.people.length === 1)
        current.people.push(traveler('Guest 2'));
      render();
      update();
    })
  );
  shareDishes.addEventListener('change', () => {
    current.ordering = shareDishes.checked ? 'shared' : 'separate';
    update();
  });
  byId('add-person').addEventListener('click', () => {
    current.people.push(traveler('Guest ' + (current.people.length + 1)));
    render();
    update();
    list.lastElementChild.querySelector('input').focus();
  });
  return {
    setMode(next) {
      mode = next;
      render();
    },
    get() {
      return {
        party: current.party,
        ordering: current.ordering,
        people: current.party === 'group' ? current.people : current.people.slice(0, 1)
      };
    }
  };
}
