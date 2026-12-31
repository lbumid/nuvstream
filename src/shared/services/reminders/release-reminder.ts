import * as Notifications from 'expo-notifications';

/** Show release reminders as banners even while the app is open. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const idFor = (mediaKey: string) => `release:${mediaKey}`;

/** Reminder ids of every release notification the OS still has scheduled. */
export async function scheduledReminderIds(): Promise<Set<string>> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  return new Set(scheduled.map((item) => item.identifier));
}

/** Asks for permission if needed. Returns false when the user has said no. */
async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Schedules a notification for 9:00 on the release day, local time.
 * Returns 'scheduled', 'denied' or 'past' (the date is not in the future).
 */
export async function scheduleReleaseReminder(
  mediaKey: string,
  title: string,
  releaseDate: string,
): Promise<'scheduled' | 'denied' | 'past'> {
  const date = new Date(`${releaseDate}T09:00:00`);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return 'past';
  if (!(await ensurePermission())) return 'denied';
  await Notifications.scheduleNotificationAsync({
    identifier: idFor(mediaKey),
    content: { title: 'Now available', body: `${title} is out today.` },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
  });
  return 'scheduled';
}

export async function cancelReleaseReminder(mediaKey: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(idFor(mediaKey));
}

export const reminderIdFor = idFor;
