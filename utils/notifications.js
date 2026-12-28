import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DEFAULT_SLOT_TIME_WINDOWS } from './mySugrImport';
import { DEFAULT_TARGETS } from './targets';

export const CONFIG_STORAGE_KEY = '@my_logs_app_config_v1';

export const DEFAULT_CONFIG = {
  lastDoctorAppointment: '',
  doctorVisits: [],
  missingSlotDaysThreshold: '10',
  sixReportsReminderDays: '15',
  slotTimeWindows: DEFAULT_SLOT_TIME_WINDOWS,
  carbRatio: '',
  targets: DEFAULT_TARGETS,
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Requests OS notification permission and sets up the Android channel.
// Call once at app startup. Returns whether permission is actually granted,
// since a silently-denied permission is the most common reason "nothing shows up".
export const setupNotifications = async () => {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('reminders', {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch (err) {
    console.warn('Notification setup warning:', err);
    return false;
  }
};

const CORE_SLOTS = ['Fasting', 'Before Lunch', 'After Lunch 2hr', 'Before Dinner', 'After Dinner', '3 AM'];

const presentNotification = async (title, body) => {
  const content = { title, body };
  try {
    // Pairing the trigger with our channel id keeps it on the HIGH-importance
    // "reminders" channel (set up in setupNotifications()) instead of whatever
    // channel Android would otherwise improvise for a plain `null` trigger.
    await Notifications.scheduleNotificationAsync({
      content,
      trigger: Platform.OS === 'android' ? { channelId: 'reminders' } : null,
    });
  } catch (err) {
    console.warn('Notification error (channel trigger), retrying without it:', err);
    try {
      await Notifications.scheduleNotificationAsync({ content, trigger: null });
    } catch (err2) {
      console.warn('Notification error (fallback):', err2);
    }
  }
};

// Fires an immediate notification with no conditions attached — use this to check
// whether notifications work on this device at all (permission, channel, build),
// separately from whether the reminder conditions themselves are true.
export const sendTestNotification = () =>
  presentNotification('🔔 Test Notification', 'If you see this, notifications are working correctly.');

// Evaluates every reminder condition as of `now` without notifying anything. Returns the
// reminders that are due plus notes for the checks that passed. Taking `now` as a parameter
// lets future days be evaluated ahead of time, so reminders can be pre-scheduled for 10 AM
// even if the app is never opened.
const evaluateReminders = (entries = [], config = DEFAULT_CONFIG, now = new Date()) => {
  const due = [];
  const notes = [];
  const nowMs = now.getTime();

  // 1. Doctor Appointment Check (at 3 months / 90 days, no earlier heads-up)
  if (config.lastDoctorAppointment) {
    const lastDate = new Date(config.lastDoctorAppointment);
    if (!isNaN(lastDate.getTime())) {
      const diffDays = Math.floor((nowMs - lastDate.getTime()) / (1000 * 86400));
      if (diffDays >= 90) {
        due.push({
          title: '🩺 Doctor Appointment Reminder',
          body: `It has been ${diffDays} days since your last appointment (${config.lastDoctorAppointment}). Please schedule your next visit.`,
          summary: 'Doctor appointment due.',
        });
      }
    }
  }

  if (entries.length === 0) {
    notes.push('No entries logged yet.');
    return { due, notes };
  }

  // 2. Missing slot check (e.g. Fasting missing for X days)
  const thresholdDays = parseInt(config.missingSlotDaysThreshold, 10) || 20;
  const cutoff = new Date(nowMs);
  cutoff.setDate(cutoff.getDate() - thresholdDays);
  const cutoffStr = cutoff.toISOString().split('T')[0];

  const missingSlot = CORE_SLOTS.find(
    (slotName) => !entries.some((e) => e.slot === slotName && e.date >= cutoffStr && !e.hidden)
  );
  if (missingSlot) {
    due.push({
      title: '⚠️ Missing Log Reminder',
      body: `You have not logged any "${missingSlot}" reading in the last ${thresholdDays} days.`,
      summary: `"${missingSlot}" missing for ${thresholdDays}+ days.`,
    });
  } else {
    notes.push(`Every core slot logged within ${thresholdDays} days.`);
  }

  // 3. Six-report full-day check reminder (all 6 core slots logged on the same day)
  const sixReportsDays = parseInt(config.sixReportsReminderDays, 10) || 14;
  const slotsLoggedByDate = {};
  entries.forEach((e) => {
    if (e.hidden || !CORE_SLOTS.includes(e.slot)) return;
    if (!slotsLoggedByDate[e.date]) slotsLoggedByDate[e.date] = new Set();
    slotsLoggedByDate[e.date].add(e.slot);
  });
  const lastCompleteDate = Object.keys(slotsLoggedByDate)
    .filter((date) => CORE_SLOTS.every((slot) => slotsLoggedByDate[date].has(slot)))
    .sort()
    .pop();

  const daysSinceComplete = lastCompleteDate
    ? Math.floor((nowMs - new Date(lastCompleteDate).getTime()) / (1000 * 86400))
    : Infinity;

  if (daysSinceComplete >= sixReportsDays) {
    due.push({
      title: '📋 Full 6-Point Check Reminder',
      body: lastCompleteDate
        ? `It has been ${daysSinceComplete} days since your last complete 6-point check (${lastCompleteDate}). Try logging a full day soon.`
        : `You haven't completed a full 6-point check yet. Try logging Fasting, Before Lunch, After Lunch, Before Dinner, After Dinner, and 3 AM all on the same day.`,
      summary: lastCompleteDate
        ? `No complete 6-point day in ${daysSinceComplete}+ days (last: ${lastCompleteDate}).`
        : 'No complete 6-point day ever logged.',
    });
  } else {
    notes.push(
      `Complete 6-point day within the last ${sixReportsDays} days${
        lastCompleteDate ? ` (last: ${lastCompleteDate}, ${daysSinceComplete}d ago)` : ''
      }.`
    );
  }

  return { due, notes };
};

// Checks all reminder conditions and posts a native notification (phone's notification
// panel) for EVERY one that's currently due — not just the first it finds. Always returns
// { fired, reason } summarizing what it found (reason lists every check's outcome), so a
// manual "Check Now" button can explain a no-op as well as confirm what fired.
export const checkReminders = async (entries = [], config = DEFAULT_CONFIG) => {
  if (!entries || !config) return { fired: false, reason: 'No entries or config.' };

  const { due, notes } = evaluateReminders(entries, config);
  for (const reminder of due) {
    await presentNotification(reminder.title, reminder.body);
  }
  return { fired: due.length > 0, reason: [...due.map((r) => r.summary), ...notes].join('\n') };
};

const DAILY_REMINDER_HOUR = 10;
// One notification per day keeps us under iOS's cap of 64 pending local notifications.
const DAILY_REMINDER_HORIZON_DAYS = 60;
const DAILY_REMINDER_ID_PREFIX = 'daily-reminder-';

// Acts as the "10 AM daily cron": evaluates the reminder conditions as of 10 AM on each of
// the next DAILY_REMINDER_HORIZON_DAYS days and pre-schedules a local notification for every
// day something is due. The OS delivers them even if the app is never opened. Call again
// whenever entries or config change — it replaces the previous schedule.
export const scheduleDailyReminders = async (entries = [], config = DEFAULT_CONFIG) => {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(DAILY_REMINDER_ID_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
    );

    if (!entries || !config) return;

    const now = new Date();
    for (let i = 0; i < DAILY_REMINDER_HORIZON_DAYS; i++) {
      const fireAt = new Date(now);
      fireAt.setDate(now.getDate() + i);
      fireAt.setHours(DAILY_REMINDER_HOUR, 0, 0, 0);
      if (fireAt <= now) continue;

      const { due } = evaluateReminders(entries, config, fireAt);
      if (due.length === 0) continue;

      const content =
        due.length === 1
          ? { title: due[0].title, body: due[0].body }
          : { title: `🔔 ${due.length} Reminders`, body: due.map((r) => r.body).join('\n\n') };

      await Notifications.scheduleNotificationAsync({
        identifier: `${DAILY_REMINDER_ID_PREFIX}${i}`,
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: fireAt,
          ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}),
        },
      });
    }
  } catch (err) {
    console.warn('Daily reminder scheduling error:', err);
  }
};