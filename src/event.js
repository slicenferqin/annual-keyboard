/**
 * 一条用量记录。四个 token 分量互不重叠，相加就是总量；output 含推理。
 * @typedef {{ts:number, agent:string, model:string, input:number, cacheRead:number, cacheWrite:number,
 *   cacheWrite1h:number, output:number, calls:number, ms:number, session?:string, unknown?:boolean, day?:string}} Usage
 * ts、ms 是毫秒。day 只在来源按天汇总、没有时刻时出现；unknown 表示上游没回报用量。
 *
 * 一句用户亲手发出的话。
 * @typedef {{ts:number, agent:string, text:string}} Prompt
 */

const count = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

/** @returns {Usage} */
export function usage({ ts, agent, model, input, cacheRead, cacheWrite, cacheWrite1h, output, calls = 1, ms, session, unknown, day }) {
  return {
    ts, agent, model: model || "", input: count(input), cacheRead: count(cacheRead), cacheWrite: count(cacheWrite),
    cacheWrite1h: count(cacheWrite1h), output: count(output), calls, ms: count(ms),
    ...(session && { session }), ...(unknown && { unknown }), ...(day && { day }),
  };
}

export const total = (event) => event.input + event.cacheRead + event.cacheWrite + event.output;

const pad = (value) => String(value).padStart(2, "0");

export function localDay(ts) {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
