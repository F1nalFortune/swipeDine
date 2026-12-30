import { useState } from 'react';
import { ScrollView } from 'react-native';
import { Button, Chip, Chips, Sheet } from '../components/ui';
import { clock, dayName } from '../lib/plan';

const TIMES = [9, 10, 11, 12, 13, 17, 17.5, 18, 18.5, 19, 19.5, 20, 20.5, 21];
const at = (day: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() + day);
  d.setHours(Math.floor(hour), (hour % 1) * 60, 0, 0);
  return d;
};
const ahead = (d: Date) => d.getTime() > Date.now() + 15 * 60_000;

// Pick a day, then a time.
export function Times({ name, busy, onPick, onClose }: { name: string; busy: boolean; onPick: (when: string) => void; onClose: () => void }) {
  const days = Array.from({ length: 14 }, (_, i) => i).filter((i) => TIMES.some((h) => ahead(at(i, h))));
  const [day, setDay] = useState(days[0]);
  const [hour, setHour] = useState<number | null>(null);
  const ok = hour !== null && ahead(at(day, hour));
  return (
    <Sheet onClose={onClose} title="Suggest a time" action="Cancel" quiet>
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 12 }}>
        <Chips label="Day">{days.map((i) => <Chip key={i} title={dayName(at(i, 12))} on={day === i} onPress={() => setDay(i)} />)}</Chips>
        <Chips label="Time">{TIMES.filter((h) => ahead(at(day, h))).map((h) => <Chip key={h} title={clock(at(day, h))} on={hour === h} onPress={() => setHour(h)} />)}</Chips>
      </ScrollView>
      <Button main title={ok ? `Send to ${name}: ${dayName(at(day, 12))}, ${clock(at(day, hour!))}` : 'Choose a day and time'} disabled={!ok || busy} onPress={() => ok && onPick(at(day, hour!).toISOString())} />
    </Sheet>
  );
}
