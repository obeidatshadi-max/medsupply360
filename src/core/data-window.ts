/**
 * The dates a "this year so far" figure really covers. Pure.
 *
 * Screens used to show sales and cash for 1 January to the latest date, called "year to date", even when the files
 * loaded start later (for example one month's sales report). The figure was right for the data, but the words said it
 * was the whole year. Here the window starts at the first loaded date when that is after 1 January, the comparison
 * with last year uses the same dates one year earlier, and `yearToDate` says whether the words "year to date" are true.
 */
import { sameDayLastYear } from "./sales-by-line";

export type DataWindow = {
  /** First day counted: 1 January, or the first loaded date when the files start later. */
  from: string;
  /** Last day counted (the latest loaded date or today). */
  to: string;
  /** The same dates one year earlier, for the comparison. */
  priorFrom: string;
  priorTo: string;
  /** True only when the loaded data starts on or before 1 January, so the figure is the whole year so far. */
  yearToDate: boolean;
};

/**
 * `to` is the window end (YYYY-MM-DD). `firstLoaded` is the earliest date of the loaded rows from 1 January of `to`'s
 * year onward, or null when nothing is loaded this year. `earlierLoaded` says whether any row is dated before that
 * 1 January: then the files reach back past the start of the year, so the year is fully covered from 1 January.
 */
export function dataWindow(to: string, firstLoaded: string | null, earlierLoaded: boolean): DataWindow {
  const yearStart = `${to.slice(0, 4)}-01-01`;
  const from = !earlierLoaded && firstLoaded !== null && firstLoaded > yearStart && firstLoaded <= to ? firstLoaded : yearStart;
  return { from, to, priorFrom: sameDayLastYear(from), priorTo: sameDayLastYear(to), yearToDate: from === yearStart };
}

/** Words to put after a figure's dates: "year to date" only when that is true. */
export function periodWords(w: Pick<DataWindow, "yearToDate">): string {
  return w.yearToDate ? "year to date" : "only these dates are loaded";
}
