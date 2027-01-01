// Every moving part and building block on one page. Development builds only (Settings → Developer → New UI parts).
// Compare it with design/screens/Parts*.png after a build.
import React, { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AssistantMark, Backdrop, Bottle, Button, Buoy, Card, Chip, Compass, DayDrop, Field, Iceberg, Lantern, LetterTile, Lighthouse, Note,
  OctoHappy, OctoReady, OctoThinking, OctoWorried, Pick, ProgressBar, Row, ScanPulse, Section, Segmented, SessionDial, SettingRow, Shell,
  Shield, SmallButton, SplashScene, Stars, Stats, StepperRow, SubHeader, Switch, TabBar, Tag, ThemeProvider, TimerDial, Txt, useUI, Water,
  WaveCurtain, type SessionDialHandle, type TabId, type WaveCurtainHandle,
} from './index';

const MOVING = { OctoHappy, OctoWorried, OctoThinking, OctoReady, Lantern, Iceberg, Shield, Bottle, Compass, Lighthouse, Buoy, Shell, AssistantMark };

export default function Gallery({ onClose }: { onClose: () => void }) {
  const system = useUI().night;
  const [night, setNight] = useState(system);
  return <ThemeProvider night={night}><Page night={night} setNight={setNight} onClose={onClose} /></ThemeProvider>;
}

function Page({ night, setNight, onClose }: { night: boolean; setNight: (v: boolean) => void; onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [seg, setSeg] = useState<'day' | 'week' | 'month'>('month');
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState<TabId>('home');
  const [splash, setSplash] = useState(false);
  const [run, setRun] = useState(0);
  const dial = useRef<SessionDialHandle>(null);
  const wave = useRef<WaveCurtainHandle>(null);
  const [zero, setZero] = useState(false);
  const end = async () => {
    setZero(true);
    await new Promise(r => setTimeout(r, 1100));
    await dial.current?.playEnd();
    await wave.current?.run(() => { setZero(false); setRun(n => n + 1); });
  };
  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ paddingBottom: 160 }}>
        <SubHeader title="New UI parts" top={top} onBack={onClose} right={<Switch on={night} onChange={setNight} label="Night" />} />
        <View style={{ padding: 20, gap: 20 }}>
          <Section title="Moving stickers">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {Object.entries(MOVING).map(([name, Part]) => (
                <View key={name} style={{ width: 104, alignItems: 'center' }}><Part size={90} /><Txt t="tiny12" tone="muted" numberOfLines={1}>{name}</Txt></View>
              ))}
              <View style={{ width: 104, alignItems: 'center' }}><Iceberg size={90} dry /><Txt t="tiny12" tone="muted">Iceberg dry</Txt></View>
            </View>
          </Section>
          <Card style={{ height: 150 }}>
            <Stars at={[[294, 34, 3], [93, 49, 2], [225, 56, 1], [240, 11, 1], [129, 40, 2], [258, 45, 3], [332, 15, 1], [229, 27, 2]]} />
            <Water tall={84} boat={174} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} />
            <View style={{ paddingVertical: 14, paddingHorizontal: 16 }}><Txt t="label13">Today's goal</Txt><Txt t="number40">72</Txt></View>
          </Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {[100, 55, 100, 0, 100, 100, 60].map((g, i) => <DayDrop key={i} day={22 + i} goal={g} today={i === 6} />)}
          </View>
          <View style={{ alignItems: 'center' }}>
            <SessionDial key={run} ref={dial} mode={mode} done={zero ? 1 : 1250 / 2700} clock={zero ? '00:00' : mode === 'break' ? '04:32' : '24:10'} label="remaining" />
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button style={{ flex: 1 }} kind="secondary" label={mode === 'break' ? 'End break' : 'Start break'} onPress={() => setMode(m => (m === 'break' ? 'focus' : 'break'))} />
            <Button style={{ flex: 1 }} kind="coral" label="End session" onPress={end} disabled={mode === 'break'} />
          </View>
          <Button label="Play the opening scene" onPress={() => setSplash(true)} />
          <View style={{ alignItems: 'center' }}><ScanPulse /></View>
          <View style={{ alignItems: 'center' }}><TimerDial><Txt t="timer58" center style={{ position: 'absolute', left: 0, right: 0, top: 83 }}>45</Txt></TimerDial></View>
          <Card>
            <Row first icon="clock" title="IELTS writing" detail="16:00–16:45" end={<SmallButton icon="play" label="Start" onPress={() => {}} />} />
            <Row icon="cal" title="Lab meeting" detail="18:00–19:00" end={<Tag label="Google" color="sea" />} />
            <SettingRow label="Notifications" end={<Switch on={on} onChange={setOn} label="Notifications" />} />
            <StepperRow label="Session length" value="25 min" onLess={() => {}} onMore={() => {}} />
          </Card>
          <Stats items={[{ value: '45 min', label: 'Focus time' }, { value: '86', label: 'Focus score' }]} />
          <Segmented items={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }]} value={seg} onChange={setSeg} />
          <Field label="Email" placeholder="alex@university.edu" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="ielts" subject="sea" /><Chip label="math" subject="foam" /><Chip label="physics" subject="urchin" /><Chip label="On" on icon="check" />
            <Pick label="45 min" on onPress={() => {}} /><Pick label="60 min" on={false} onPress={() => {}} />
            <LetterTile letter="i" color="sea" /><LetterTile letter="m" color="foam" /><LetterTile letter="p" color="urchin" />
          </View>
          <ProgressBar value={0.6} label="60%" />
          <Note icon="bulb" tone="sea">A note with the sea colour.</Note>
        </View>
      </ScrollView>
      <TabBar active={tab} onPress={setTab} bottom={bottom} />
      <WaveCurtain ref={wave} />
      {splash && <SplashScene ready onDone={() => setSplash(false)} />}
    </View>
  );
}
