/**
 * Entry point bundled into demo/index.html (scripts/build-demo.mjs): the promotional demo's account views use
 * the same calculation code as the app, so the two can never disagree.
 */
export { PERIOD_DAYS, VIEWS, privateInsights, segmentComparison, summarizeAccountRows, tenderBoard, viewRows, viewSummary } from "./accounts";
export { demoLedger, demoPortfolio } from "./ledger";
export { nextStep } from "@/core/portfolio";
export { GLOSSARY, GLOSSARY_ENTRIES, PAGE_TERMS, glossaryEntry, hasMore } from "@/core/glossary";
export { tipHtml, tipPanelHtml } from "@/core/glossary-html";
export { DEMO_ALERT_TOPIC, INSIGHT_HELP } from "@/core/insight-help";
export { LEVEL_LABEL } from "@/core/opportunities";
export { SADAF_PROFILE, customerProfileStore, demoActionKey, normalizeCustomerProfile, profileDraftFromText } from "./customer-profiles";
export { demoProductReorders, demoReadiness, checkDemoImport, SNAPSHOT_SAMPLE, SNAPSHOT_BAD_SAMPLE } from "./prediction-demo";
export { SPECS as IMPORT_SPECS } from "@/core/import/specs";
export { createCustomerPresentation } from "./customer-presentation";
export { tenderCsvRows, tenderDetailHtml, tenderResultsPrefillRows, tenderScreenHtml } from "./tender-screen";
export { tenderPricesCsvRows, tenderPricesHtml } from "./tender-prices-screen";
export { addPersonHtml, settingsCsvRows, settingsHtml } from "./settings-screen";
export { freshnessHtml } from "./freshness-demo";
export { accountHolder, productAssignHtml, salesForceCsvRows, salesForceHtml, salesPersonHtml } from "./sales-force-demo";
export { historyCsvRows, historyHtml } from "./history-screen";
export { channelsHtml, machineDetailsHtml, manualChannelHtml, samplePreviewHtml, serviceDataStripHtml, tenderChannelHtml, tenderDataStripHtml } from "./channels-screen";
export { supportCsvRows, supportHtml } from "./support-screen";
export { LANDING_CSS, landingHtml } from "./landing-html";
export { dealMarginCsvRows, dealMarginHtml, mountDealMargin } from "./deal-margin-screen";

export { expiryAlertsHtml, demoExpiryItems } from "./expiry-screen";
export { callListHtml, demoCallList, demoOrderPlan, orderPlanHtml } from "./smart-screens";
export { customerBalancesHtml, demoCustomerBalances } from "./customer-balances-screen";
