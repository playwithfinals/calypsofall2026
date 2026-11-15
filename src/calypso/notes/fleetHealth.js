// Real "Mission Control" logic, not decoration: a genuine Argo cycle
// is 10 days (confirmed across NOAA, Euro-Argo, and BSH -- every
// float rises, transmits, and dives again on that schedule). Real
// Argo operators (Euro-Argo's own Fleet Monitoring dashboard) track
// exactly this: how long since a float's last transmission, flagging
// ones that have gone quiet longer than their normal cycle allows.
// These thresholds are multiples of that real 10-day cycle, not
// arbitrary numbers.
const CYCLE_DAYS = 10;
const OK_THRESHOLD_DAYS = CYCLE_DAYS * 1.5;   // 15 days -- a little transmission delay is normal
const OVERDUE_THRESHOLD_DAYS = CYCLE_DAYS * 3; // 30 days -- three missed cycles is a real red flag

export function getFleetStatus(float, now = new Date()) {
  const lastReport = new Date(float.time);
  const daysSince = Math.floor((now - lastReport) / (1000 * 60 * 60 * 24));

  let status;
  if (daysSince <= OK_THRESHOLD_DAYS) status = 'reporting on schedule';
  else if (daysSince <= OVERDUE_THRESHOLD_DAYS) status = 'overdue';
  else status = 'gone quiet';

  return { daysSince, status };
}
