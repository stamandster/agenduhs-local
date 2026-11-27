"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { exceedsMeetingScheduleLimit, latestMeetingDay } from "@/lib/meeting-schedule";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const months = Array.from({ length: 12 }, (_, index) => new Date(2020, index, 1).toLocaleString(undefined, { month: "short" }));
const pad = (value: number) => String(value).padStart(2, "0");
const minuteChoices = Array.from({ length: 12 }, (_, index) => pad(index * 5));
type CalendarView = "days" | "months" | "years";

function MinuteCombobox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const choices = minuteChoices.filter((choice) => choice.startsWith(search ?? ""));

  function choose(choice: string) { onChange(choice); setSearch(null); setOpen(false); }
  function handleKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault(); setOpen(true);
      setActive((current) => Math.max(0, Math.min(choices.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter" && open && choices[active]) {
      event.preventDefault(); choose(choices[active]);
    } else if (event.key === "Escape") { setSearch(null); setOpen(false); }
  }

  return <div className="time-field"><label htmlFor={`${id}-input`}>Minute</label><div className="minute-combobox">
    <input id={`${id}-input`} className="field" type="text" inputMode="numeric" maxLength={2} value={search ?? value} onFocus={(event) => { event.target.select(); setSearch(null); setActive(0); setOpen(true); }} onBlur={() => { setSearch(null); setOpen(false); }} onChange={(event) => { setSearch(event.target.value.replace(/\D/g, "").slice(0, 2)); setActive(0); setOpen(true); }} onKeyDown={handleKeys} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-choices`} aria-activedescendant={open && choices[active] ? `${id}-${choices[active]}` : undefined} />
    <button type="button" className="minute-combobox-trigger" aria-label="Show five-minute choices" aria-expanded={open} onPointerDown={(event) => event.preventDefault()} onClick={() => { setSearch(null); setActive(0); setOpen((current) => !current); }}><ChevronDown size={14} /></button>
    {open && <div className="minute-combobox-list" id={`${id}-choices`} role="listbox" aria-label="Five-minute choices">{choices.length ? choices.map((choice, index) => <button type="button" role="option" id={`${id}-${choice}`} aria-selected={active === index} className={active === index ? "active" : ""} key={choice} onPointerDown={(event) => event.preventDefault()} onClick={() => choose(choice)}>{choice}</button>) : <span>No five-minute match</span>}</div>}
  </div></div>;
}

function initialDate(value: string) {
  const parsed = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? new Date(`${value}:00`) : new Date();
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function DateTimePicker({ value, onChange, disabled = false }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  const [view, setView] = useState<CalendarView>("days");
  const [day, setDay] = useState("");
  const [hour, setHour] = useState("12");
  const [minute, setMinute] = useState("00");
  const [period, setPeriod] = useState<"AM" | "PM">("PM");
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, [open]);

  function show() {
    const current = new Date();
    const previous = initialDate(value);
    const date = new Date(previous.getTime() < Math.floor(current.getTime() / 60_000) * 60_000 || exceedsMeetingScheduleLimit(previous, current) ? current : previous);
    date.setMinutes(Math.ceil(date.getMinutes() / 5) * 5, 0, 0);
    setNow(current);
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setView("days");
    setDay(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
    setHour(String(date.getHours() % 12 || 12));
    setMinute(pad(date.getMinutes()));
    setPeriod(date.getHours() < 12 ? "AM" : "PM");
    setError(""); setOpen(true);
  }

  function save() {
    const h = Number(hour);
    const m = Number(minute);
    if (!day || !Number.isInteger(h) || h < 1 || h > 12 || !Number.isInteger(m) || m < 0 || m > 55 || m % 5 !== 0) {
      setError("Choose a day and a time in five-minute increments."); return;
    }
    const hours24 = h % 12 + (period === "PM" ? 12 : 0);
    const next = `${day}T${pad(hours24)}:${pad(m)}`;
    const check = new Date(`${next}:00`);
    if (Number.isNaN(check.getTime()) || check.getFullYear() !== Number(day.slice(0, 4)) || check.getMonth() + 1 !== Number(day.slice(5, 7)) || check.getDate() !== Number(day.slice(8, 10)) || check.getHours() !== hours24 || check.getMinutes() !== m) {
      setError("That local date or time is unavailable. Choose another one."); return;
    }
    if (check.getTime() < Math.floor(Date.now() / 60_000) * 60_000) {
      setError("Choose the current time or a future date and time."); return;
    }
    if (exceedsMeetingScheduleLimit(check, new Date())) {
      setError("Choose a date no more than one year from today."); return;
    }
    onChange(next); setOpen(false);
  }

  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const decadeStart = Math.floor(month.getFullYear() / 10) * 10;
  const yearChoices = Array.from({ length: 12 }, (_, index) => decadeStart + index - 1);
  const stepLabel = view === "days" ? "month" : view === "months" ? "year" : "decade";
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth();
  const today = new Date(thisYear, thisMonth, now.getDate());
  const latestDay = latestMeetingDay(now);
  const latestYear = latestDay.getFullYear();
  const latestMonth = latestDay.getMonth();
  const canMoveBack = view === "days"
    ? month.getFullYear() > thisYear || (month.getFullYear() === thisYear && month.getMonth() > thisMonth)
    : view === "months" ? month.getFullYear() > thisYear : decadeStart > Math.floor(thisYear / 10) * 10;
  const canMoveForward = view === "days"
    ? month.getFullYear() < latestYear || (month.getFullYear() === latestYear && month.getMonth() < latestMonth)
    : view === "months" ? month.getFullYear() < latestYear : decadeStart < Math.floor(latestYear / 10) * 10;
  const selected = value ? initialDate(value) : null;
  const display = selected ? selected.toLocaleString(undefined, { weekday: "short", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Choose date and time";

  function move(step: number) {
    setDay("");
    setMonth((current) => view === "days"
      ? new Date(current.getFullYear(), current.getMonth() + step, 1)
      : new Date(current.getFullYear() + step * (view === "years" ? 10 : 1), current.getMonth(), 1));
  }

  return <>
    <button type="button" className="field date-time-trigger" onClick={show} disabled={disabled} aria-label={`When: ${display}`}><CalendarDays size={18} aria-hidden="true" /><span>{display}</span><Clock3 size={16} aria-hidden="true" /></button>
    <Dialog open={open} onOpenChange={setOpen} title="Choose date and time" description="Choose the current local minute or a date within one year from today.">
      <div className="calendar-view-switch" role="group" aria-label="Calendar view">{([ ["days", "Day"], ["months", "Month"], ["years", "Year"] ] as const).map(([calendarView, label]) => <button type="button" key={calendarView} className={view === calendarView ? "selected" : ""} aria-pressed={view === calendarView} onClick={() => setView(calendarView)}>{label}</button>)}</div>
      <div className="calendar-toolbar"><button className="icon-button" type="button" aria-label={`Previous ${stepLabel}`} disabled={!canMoveBack} onClick={() => move(-1)}><ChevronLeft size={18} /></button><div className="calendar-toolbar-title" aria-live="polite"><strong>{view === "days" ? month.toLocaleString(undefined, { month: "long", year: "numeric" }) : view === "months" ? month.getFullYear() : `${decadeStart}–${decadeStart + 9}`}</strong></div><button className="icon-button" type="button" aria-label={`Next ${stepLabel}`} disabled={!canMoveForward} onClick={() => move(1)}><ChevronRight size={18} /></button></div>
      {view === "days" ? <div className="calendar-grid" role="group" aria-label="Choose a day">{weekdays.map((name) => <span className="calendar-weekday" key={name}>{name}</span>)}{Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: daysInMonth }, (_, index) => {
        const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
        const iso = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
        return <button type="button" className={`calendar-day ${day === iso ? "selected" : ""}`} key={iso} aria-label={date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} aria-pressed={day === iso} disabled={date < today || date > latestDay} onClick={() => setDay(iso)}>{index + 1}</button>;
      })}</div> : view === "months" ? <div className="calendar-choice-grid" role="group" aria-label="Choose a month">{months.map((name, index) => <button type="button" className={`calendar-choice ${month.getMonth() === index ? "selected" : ""}`} key={name} aria-pressed={month.getMonth() === index} disabled={(month.getFullYear() === thisYear && index < thisMonth) || (month.getFullYear() === latestYear && index > latestMonth)} onClick={() => { setMonth(new Date(month.getFullYear(), index, 1)); setDay(""); setView("days"); }}>{name}</button>)}</div> : <div className="calendar-choice-grid" role="group" aria-label="Choose a year">{yearChoices.map((year) => <button type="button" className={`calendar-choice ${month.getFullYear() === year ? "selected" : ""} ${year < decadeStart || year > decadeStart + 9 ? "outside" : ""}`} key={year} aria-pressed={month.getFullYear() === year} disabled={year < thisYear || year > latestYear} onClick={() => { setMonth(new Date(year, month.getMonth(), 1)); setDay(""); setView("months"); }}>{year}</button>)}</div>}
      <div className="calendar-time"><span>Time</span><div className="calendar-time-inputs"><label>Hour<input className="field" type="text" inputMode="numeric" maxLength={2} value={hour} onChange={(event) => setHour(event.target.value)} aria-label="Hour" /></label><span className="time-colon">:</span><MinuteCombobox value={minute} onChange={setMinute} /><div className="period-switch" role="group" aria-label="Time of day"><button type="button" className={period === "AM" ? "selected" : ""} aria-pressed={period === "AM"} onClick={() => setPeriod("AM")}>AM</button><button type="button" className={period === "PM" ? "selected" : ""} aria-pressed={period === "PM"} onClick={() => setPeriod("PM")}>PM</button></div></div><div className="calendar-time-actions"><button type="button" className="calendar-time-action" aria-label="Cancel date and time" title="Cancel" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button><button type="button" className="calendar-time-action calendar-time-action-primary" aria-label="Use this date and time" title="Use this date and time" onClick={save}><Check size={18} aria-hidden="true" /></button></div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Dialog>
  </>;
}
