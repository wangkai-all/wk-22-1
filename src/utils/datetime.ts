import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import isBetween from "dayjs/plugin/isBetween";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(isBetween);

export function formatDateTime(date: Date, tz = "Asia/Shanghai"): string {
  return dayjs(date).tz(tz).format("YYYY-MM-DD HH:mm:ss");
}

export function isSameDay(date1: Date, date2: Date, tz = "Asia/Shanghai"): boolean {
  return dayjs(date1).tz(tz).isSame(dayjs(date2).tz(tz), "day");
}

export function addMinutes(date: Date, minutes: number): Date {
  return dayjs(date).add(minutes, "minute").toDate();
}

export function addHours(date: Date, hours: number): Date {
  return dayjs(date).add(hours, "hour").toDate();
}

export function addDays(date: Date, days: number): Date {
  return dayjs(date).add(days, "day").toDate();
}

export function diffInMinutes(date1: Date, date2: Date): number {
  return dayjs(date1).diff(dayjs(date2), "minute");
}

export function diffInHours(date1: Date, date2: Date): number {
  return dayjs(date1).diff(dayjs(date2), "hour");
}

export function isBefore(date1: Date, date2: Date): boolean {
  return dayjs(date1).isBefore(dayjs(date2));
}

export function isAfter(date1: Date, date2: Date): boolean {
  return dayjs(date1).isAfter(dayjs(date2));
}

export function isWithinRange(date: Date, start: Date, end: Date): boolean {
  return dayjs(date).isBetween(dayjs(start), dayjs(end), null, "[]");
}

export function getDateKey(date: Date, tz = "Asia/Shanghai"): string {
  return dayjs(date).tz(tz).format("YYYY-MM-DD");
}

export function getTimeSlotKey(startTime: Date, endTime: Date): string {
  return `${dayjs(startTime).format("HH:mm")}-${dayjs(endTime).format("HH:mm")}`;
}
