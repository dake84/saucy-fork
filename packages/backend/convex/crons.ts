import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.daily(
  "delete old transcripts",
  { hourUTC: 3 },
  internal.transcripts.expire,
  {},
);
crons.hourly(
  "delete old IP addresses",
  { minuteUTC: 30 },
  internal.writeAddresses.expire,
  {},
);
export default crons;
