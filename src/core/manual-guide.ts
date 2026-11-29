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
  "Use this page for information that is not in Alpha: your machines at customers, your sales team and their targets, and the numbers of your support teams. Pick the part below that fits what you want to do.";

export const MANUAL_GUIDE: GuidePart[] = [
  {
    title: "A. Add many machines or people at once (upload a file)",
    when: "Use this for a full list: all the machines at your customers, or your whole sales team.",
    steps: [
      "Under “Starter files”, download the file for what you want to add: Installed equipment, or Sales force and targets.",
      "Open it in Excel. Fill one row for each machine or each person. Keep the column headings as they are.",
      "Leave a cell empty if you do not know it. An empty cell never deletes what is already saved.",
      "Save the file, then click “Excel workbook or CSV files” and choose it. A workbook with several tabs is fine: each tab is read on its own.",
      "Check the preview: the type of each tab, how many rows were read, and any rows with a problem. If a type or a column is not found, choose it from the list.",
      "Type your name, then press “Confirm and save”. Nothing is saved before you press it.",
      "See the result under “Recent uploads” and in Data → Update history. A person already in the sales team is updated by name, not added twice.",
    ],
  },
  {
    title: "B. Add or correct one machine (fill a form)",
    when: "Use this for a single machine. No file is needed.",
    steps: [
      "If the machine was sold through Alpha, it is already in the list: go to “Machine details”, choose it, fill what you know (warranty, service contract, install date), and press “Save the details”.",
      "If the machine is not in Alpha (for example, a machine you placed without a sale), use “Add a new machine”.",
      "Leave empty what you do not know. You can come back and add it later.",
    ],
  },
  {
    title: "C. Enter numbers for support teams",
    when: "Use this for teams such as service, warehouse or finance, each time you measure them.",
    steps: [
      "Go to “Support functions: indicators and readings” at the bottom of the page.",
      "The first time, add an indicator with its target, for example “Supplier deliveries on time, at least 90%”.",
      "Each time you measure it, open “Record a reading” under that indicator, enter the number and the day, and save.",
    ],
  },
];
