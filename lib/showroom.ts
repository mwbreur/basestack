import {syncCancellation} from "./costs";
import { db, logAudit, setJobStatus, settled } from "./db";
import { registration } from "./registration";

type Row = {
  id: number;
  slug: string;
  price_cents: number;
  status: string;
  hidden: number;
  job_id: number;
  stage: string | null;
};
const closed = ["Gereed", "Afgehaald"];

// Only completed work on this motorcycle can offer a showroom return.
// Look at every order, so an older job cannot override ongoing work.
export function showroomState(bikeId: number, jobId?: number) {
  const bike = db
    .prepare(
      `SELECT b.id,b.slug,b.price_cents,b.status,b.hidden,j.id job_id,s.name stage
 FROM bikes b JOIN service_jobs j ON j.bike_id=b.id LEFT JOIN job_statuses s ON s.id=j.status
 WHERE b.id=? AND (? IS NULL OR j.id=?) ORDER BY j.id DESC LIMIT 1`,
    )
    .get(bikeId, jobId ?? null, jobId ?? null) as Row | undefined;
  if (!bike || !closed.includes(bike.stage ?? "")) return null;
  const r = registration(bikeId);
  if (r.archived) return null;
  const other = db
    .prepare(
      `SELECT 1 FROM service_jobs j LEFT JOIN job_statuses s ON j.status=s.id
   WHERE j.bike_id=? AND j.id<>? AND COALESCE(s.name,'') NOT IN ('Gereed','Afgehaald','Geannuleerd') LIMIT 1`,
    )
    .get(bikeId, bike.job_id);
  const reason: "ownership"|"purpose"|"busy"|"price"|"sold"|"live"|"ready" =
    r.owner !== "company" || r.customer_id !== null
      ? "ownership"
      : !["stock", "workshop"].includes(r.purpose)
        ? "purpose"
        : other
          ? "busy"
          : bike.status === "sold"
            ? "sold"
            : bike.price_cents < 5000 || bike.price_cents > 500000000
              ? "price"
              : r.purpose === "stock" &&
                  !bike.hidden &&
                  bike.status === "available"
                ? "live"
                : "ready";
  return {
    bike,
    r,
    reason: reason as typeof reason,
    stamp: JSON.stringify([
      bike.id,
      bike.job_id,
      bike.stage,
      r.revision,
      bike.status,
      bike.hidden,
      bike.price_cents,
    ]),
  };
}

export const updateWorkStatus = db.transaction(
  (jobId: number, status: string, actor: string) => {
    if(settled(jobId))throw Error('locked');
    setJobStatus(jobId, status);
    syncCancellation(jobId,status==="Geannuleerd",actor);
    if (!closed.includes(status)) return;
    const id = db
      .prepare("SELECT bike_id FROM service_jobs WHERE id=?")
      .pluck()
      .get(jobId) as number | null;
    if (!id) return;
    const state = showroomState(id, jobId);
    if (
      !state ||
      state.r.purpose !== "workshop" ||
      !["ready", "price"].includes(state.reason)
    )
      return;
    // Readiness restores inventory membership only. Publication remains an explicit choice.
    db.prepare("UPDATE bikes SET hidden=1 WHERE id=?").run(id);
    db.prepare(
      "UPDATE bike_registration SET purpose='stock',revision=revision+1 WHERE bike_id=?",
    ).run(id);
    logAudit(
      actor,
      "bike.return_to_stock",
      String(id),
      JSON.stringify({ jobId }),
    );
  },
);

export const returnToShowroom = db.transaction(
  (bikeId: number, jobId: number, stamp: string, actor: string) => {
    const state = showroomState(bikeId, jobId);
    if (state?.reason !== "ready" || state.stamp !== stamp) return false;
    db.prepare(
      "UPDATE bike_registration SET purpose='stock',revision=revision+1 WHERE bike_id=?",
    ).run(bikeId);
    db.prepare("UPDATE bikes SET hidden=0,status='available' WHERE id=?").run(
      bikeId,
    );
    logAudit(
      actor,
      "bike.showroom",
      String(bikeId),
      JSON.stringify({ jobId, prior: state.bike.status }),
    );
    return true;
  },
);
