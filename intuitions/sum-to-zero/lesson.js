// Each experiment has a DOM-free model and a companion reading.
export {};

/**
 * @typedef {{label: string, hint?: string} & (
 *  {value: number, min: number, max: number, step: number} |
 *  {value: string, options: Record<string,string>}
 * )} Control
 * @typedef {{controls: Record<string,Control>, run: (params: any) => any}} Model
 * @typedef {{label:string, params:Record<string,number|string>, note:string}} Scene
 * @typedef {{
 *  id:string, title:string, question:string, source:string, intro:string,
 *  scenes:Scene[], gesture:string|((p:any,r:any)=>string),
 *  sum?:(p:any,r:any)=>[[string,number],[string,number],[string,number]],
 *  tryIt:string, figure:(p:any,r:any)=>string, caption:(p:any,r:any,brief?:boolean)=>string,
 *  prediction:{options:string[],correct:number,hint:string},
 *  body:string, brief:string, check:[string,string]
 * }} Lesson
 */
