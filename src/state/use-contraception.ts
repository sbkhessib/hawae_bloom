import { tContraception as t } from "@/src/i18n/texts/contraception";
import { reminderPlan, type Contraception } from "@/src/lib/contraception";
import { toIsoDate } from "@/src/lib/dates";
import { cancelScheduledNotification, scheduleHealthReminder } from "@/src/lib/notifications";
import { useCycle } from "@/src/state/cycle-context";
import { usePatientData } from "@/src/state/patient-data-context";
import { useNotifications } from "@/src/state/use-notifications";

/** The method and its reminders always change together: no reminder survives the method it belongs to. */
export function useContraception() {
  const { settings, updateSettings } = useCycle();
  const { data, addReminder, updateReminder, deleteReminder } = usePatientData();
  const notifications = useNotifications();
  const current = settings.contraception;

  async function removeReminders() {
    for (const id of current?.reminderIds ?? []) {
      await cancelScheduledNotification(data.reminders.find((item) => item.id === id)?.notificationId).catch(
        () => undefined,
      );
      deleteReminder(id);
    }
  }

  /** Returns false when the phone does not allow notifications: the dates are kept all the same. */
  async function save(next: Omit<Contraception, "reminderIds">): Promise<boolean> {
    await removeReminders();
    const plan = reminderPlan({ ...next, reminderIds: [] }, toIsoDate(new Date()));
    const allowed = plan.length ? await notifications.enable().catch(() => false) : true;
    const created = plan.map(({ startDate, frequency, kind }) => {
      const reminder = {
        type: "medication" as const,
        title: kind === "injection" ? t("injectionEvent") : t(kind),
        time: next.time,
        startDate,
        frequency,
        enabled: true,
      };
      return { ...reminder, id: addReminder(reminder) };
    });
    updateSettings({ contraception: { ...next, reminderIds: created.map(({ id }) => id) } });
    if (allowed)
      for (const reminder of created) {
        const notificationId = await scheduleHealthReminder(reminder, notifications.showDetails).catch(() => null);
        if (notificationId) updateReminder(reminder.id, { notificationId });
      }
    return allowed;
  }

  async function stop() {
    await removeReminders();
    updateSettings({ contraception: null });
  }

  return { current, save, stop };
}
