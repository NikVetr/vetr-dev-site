// Each experiment has a DOM-free model and a companion reading.
export {};

/**
 * @typedef {{label: string, hint?: string} & (
 *  {value: number, min: number, max: number, step: number} |
 *  {value: string, options: Record<string,string>}
 * )} Control
 * @typedef {{controls: Record<string,Control>, run: (params: any) => any}} Model
 * @typedef {{
 *  id:string, title:string, question:string, source:string, intro:string,
 *  tryIt:string, figure:(p:any,r:any)=>string, caption:(p:any,r:any)=>string,
 *  body:string, check:[string,string]
 * }} Lesson
 */
