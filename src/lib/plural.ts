/**
 * A count with its noun: "1 photo", "2 photos", "1,204 photos".
 *
 * The site spelled this out as a ternary in 83 places, and they had drifted:
 * some grouped thousands and some did not, and a few printed "1 photos".
 *
 * The number is grouped in a fixed locale for the reason formatDate fixes its
 * own: a client component formatting in the browser's locale can disagree
 * with what the server rendered.
 *
 *   plural(1, 'photo')            "1 photo"
 *   plural(1204, 'photo')         "1,204 photos"
 *   plural(2, 'entry', 'entries') "2 entries"
 */
export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`
}
