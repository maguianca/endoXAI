/**
 * ══════════════════════════════════════════════════════
 * EndoTrack — Canonical Date Utilities (Native JS Fixed)
 * ══════════════════════════════════════════════════════
 */

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Returns the current date in the user's local wall-clock time
 * as an ISO string: "YYYY-MM-DD".
 */
export function todayLocalISO(): string {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Returns an ISO string "YYYY-MM-DD" for a specific year, month, and day.
 */
export function formatToISO(year: number, month: number, day: number): string {
    const yStr = String(year).padStart(4, '0');
    const mStr = String(month + 1).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    return `${yStr}-${mStr}-${dStr}`;
}

/**
 * Returns the number of days in a specific month of a year.
 */
export function getDaysInMonth(year: number, month: number): number {
    return new Date(year, month + 1, 0).getDate();
}

/**
 * Returns the day of the week for the 1st of the month.
 * Returns 0=Mon, ..., 6=Sun.
 */
export function getFirstDayOfMonth(year: number, month: number): number {
    const dow = new Date(year, month, 1).getDay();
    return (dow + 6) % 7;
}

/**
 * Checks if a given date string is today.
 */
export function isToday(isoDate: string): boolean {
    return isoDate === todayLocalISO();
}

/**
 * Returns the month and year label (e.g., "March 2026").
 */
export function getMonthYearLabel(year: number, month: number): string {
    return `${MONTH_NAMES[month]} ${year}`;
}

/**
 * Parses an ISO date into year, month, day components.
 */
export function parseISO(iso: string) {
    if (!iso) return { year: 0, month: 0, day: 0 };
    const parts = iso.split('-');
    return {
        year: parseInt(parts[0], 10),
        month: parseInt(parts[1], 10) - 1, // Lunile in native merg de la 0
        day: parseInt(parts[2], 10)
    };
}
/**
 * Returns a human-readable full date string: "WEEKDAY, MONTH DAY, YEAR"
 * Example: "SATURDAY, MARCH 21, 2026"
 */
export function formatFullDate(iso: string): string {
    if (!iso) return "";
    const [year, month, day] = iso.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const weekday = date.toLocaleDateString("en-US", { weekday: 'long' }).toUpperCase();
    const monthName = MONTH_NAMES[month - 1].toUpperCase();
    return `${weekday}, ${monthName} ${day}, ${year}`;
}
