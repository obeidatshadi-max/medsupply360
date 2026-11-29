/**
 * The step-by-step guide at the top of the Manual entry page, in plain English. The live app and the demo both render
 * this one text, so the two always say the same thing.
 */

export interface GuidePart {
  /** Short heading, e.g. "Add many machines or people at once". */
  title: string;
  /** When to use this part, in one sentence. */
  when: string;
  /** The steps, in order. */
  steps: string[];
}

export const MANUAL_GUIDE_INTRO =
  "Use this page for information that is not in Alpha: your machines at customers, your sales team and their targets, and the numbers of your support teams. There are two ways to add machines and people: type them on the screen one at a time, or download the Excel sheet, fill it and upload it to add many at once.";

export const MANUAL_GUIDE: GuidePart[] = [
  {
    title: "Way 1. Type it on the screen (one at a time)",
    when: "Best for one machine or one person. No file is needed.",
    steps: [
      "A machine sold through Alpha is already in the list: go to “Machine details”, choose it, fill what you know (warranty, service contract, install date), and press “Save the details”.",
      "A machine that is not in Alpha (for example, one placed without a sale): use “Add a new machine”.",
      "A new person in the sales team: open the Sales force page and use “Add a sales person”.",
      "Leave empty what you do not know. You can come back and add it later.",
    ],
  },
  {
    title: "Way 2. Download the Excel sheet, fill it, upload it (many at once)",
    when: "Best for a full list: all the machines at your customers, or your whole sales team.",
    steps: [
      "Under “Starter files”, download the sheet you need: Installed equipment, or Sales force and targets.",
      "Open it in Excel. It has the right column headings and one made-up example row: delete the example row.",
      "Fill one row for each machine or each person. Keep the column headings as they are. Leave a cell empty if you do not know it: an empty cell never deletes what is already saved.",
      "Save the file, then click “Excel workbook or CSV files” and choose it.",
      "Check the preview: the type of the file, how many rows were read, and any rows with a problem. If a type or a column is not found, choose it from the list.",
      "Type your name, then press “Confirm and save”. Nothing is saved before you press it.",
      "See the result under “Recent uploads” and in Data → Update history. A person already in the sales team is updated by name, not added twice.",
    ],
  },
  {
    title: "Support teams: enter their numbers",
    when: "For teams such as service, warehouse or finance, each time you measure them.",
    steps: [
      "Go to “Support functions: indicators and readings” at the bottom of the page.",
      "The first time, add an indicator with its target, for example “Supplier deliveries on time, at least 90%”.",
      "Each time you measure it, open “Record a reading” under that indicator, enter the number and the day, and save.",
    ],
  },
];
