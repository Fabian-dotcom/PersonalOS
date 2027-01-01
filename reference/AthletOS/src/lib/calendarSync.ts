import * as Calendar from "expo-calendar/legacy";
import { AppEvent, CategoryKey } from "./types";

type SyncDB = { events: AppEvent[] };
type Add = (event: Omit<AppEvent, "id">) => string;
type Update = (id: string, patch: Partial<AppEvent>) => void;

export async function syncWithDeviceCalendar(db: SyncDB, addEvent: Add, updateEvent: Update) {
  let permission = await Calendar.getCalendarPermissionsAsync();
  if (permission.status !== "granted") permission = await Calendar.requestCalendarPermissionsAsync();
  if (permission.status !== "granted") throw new Error("Kalenderzugriff wurde nicht erlaubt.");

  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  if (!calendars.length) throw new Error("Auf dem Gerät wurde kein Kalender gefunden.");
  const writable = calendars.find(c => c.allowsModifications && c.isPrimary) ?? calendars.find(c => c.allowsModifications);
  if (!writable) throw new Error("Keiner der Gerätekalender ist beschreibbar.");

  const start = new Date(); start.setDate(start.getDate() - 90); start.setHours(0, 0, 0, 0);
  const end = new Date(); end.setDate(end.getDate() + 180); end.setHours(23, 59, 59, 999);
  const deviceEvents = await Calendar.getEventsAsync(calendars.map(c => c.id), start, end);
  const byId = new Map(db.events.filter(e => e.externalCalendarId).map(e => [e.externalCalendarId!, e]));
  let imported = 0, updated = 0, exported = 0;

  for (const event of deviceEvents) {
    if (!event.startDate || !event.endDate || !event.title) continue;
    const local = byId.get(event.id);
    const patch: Partial<AppEvent> = {
      title: event.title,
      start: new Date(event.startDate).toISOString(),
      end: new Date(event.endDate).toISOString(),
      location: event.location ?? undefined,
      externalCalendarId: event.id,
      externalCalendarCalendarId: event.calendarId,
    };
    if (local) {
      const localChanged = local.updatedAt && new Date(local.updatedAt).getTime() > new Date(event.lastModifiedDate ?? event.startDate).getTime();
      const same = local.title === patch.title && local.start === patch.start && local.end === patch.end && (local.location ?? "") === (patch.location ?? "");
      if (!same && localChanged) {
        await Calendar.updateEventAsync(event.id, { title: local.title, startDate: new Date(local.start), endDate: new Date(local.end), location: local.location ?? undefined });
        exported++;
      } else if (!same) {
        updateEvent(local.id, patch);
        updated++;
      }
    } else {
      addEvent({ title: patch.title!, start: patch.start!, end: patch.end!, location: patch.location, externalCalendarId: event.id, externalCalendarCalendarId: event.calendarId, category: "other" as CategoryKey, priority: "normal", flexible: false, repeat: "none" });
      imported++;
    }
  }

  for (const local of db.events) {
    if (local.externalCalendarId || local.start < start.toISOString() || local.start > end.toISOString()) continue;
    const id = await Calendar.createEventAsync(writable.id, {
      title: local.title,
      startDate: new Date(local.start),
      endDate: new Date(local.end),
      location: local.location ?? undefined,
      notes: "PersonalOS",
    });
    updateEvent(local.id, { externalCalendarId: id, externalCalendarCalendarId: writable.id });
    exported++;
  }
  return { imported, updated, exported, calendar: writable.title };
}
