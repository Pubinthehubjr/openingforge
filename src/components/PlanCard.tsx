import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { gapPath, useNextGap } from '../book/useNextGap';
import { dailyGoal, paceOf, shownGoal } from '../lib/dailyGoal';
import { bringBack, practisedSince } from '../lib/gameScan';
import { useGames, useScan } from '../lib/gamesService';
import { SIDE_IDS } from '../lib/groups';
import { PlanTask, makeTasks, remaining, taskTitle } from '../lib/plan';
import { dayKey } from '../lib/practice';
import { usePractice } from '../lib/practiceService';
import { endOf, phaseOf } from '../lib/tournament';
import { useRepertoires } from '../lib/store';
import { nudgeToday, setPlan, setPlanDone, useTraining } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';
import { Button, Card, Icon, IconName, ProgressRing, icons } from './ui';

export interface TodayPlan {
  tasks: { task: PlanTask; left: number }[];
  minutes: number;
  reason?: string;
  /** Whether the user can ask for less or more today. Not with a fixed goal. */
  canNudge: { less: boolean; more: boolean } | null;
}

/** Today's date, checked again whenever the screen or the app is opened. */
export function useToday(): string {
  const [day, setDay] = useState(() => dayKey(new Date()));
  useFocusEffect(
    useCallback(() => {
      const check = () => setDay(dayKey(new Date()));
      check();
      const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
      return () => sub.remove();
    }, []),
  );
  return day;
}

/** Today's plan, made the first time it is needed each day. Null while that waits for something. */
export function usePlan(day: string): TodayPlan | null {
  const training = useTraining();
  const { repertoires, loaded } = useRepertoires();
  const games = useGames();
  const scan = useScan();
  const gap = useNextGap();
  const plan = training?.plan;
  const practice = usePractice();
  const goals = training?.goals;
  const nudge = training?.days[day]?.nudge;
  const ready = !!training && !!practice && !!goals?.mode && loaded && games.loaded && gap !== undefined;
  const tournament = training?.tournament ?? null;
  const phase = phaseOf(tournament, day);
  const by = tournament && phase ? endOf(tournament.day) : undefined;
  const madeFor = [goals?.mode, goals?.minutes, nudge ?? 0, phase].join(' ');
  const current = !!plan && plan.day === day && plan.madeFor === madeFor;

  useEffect(() => {
    if (!ready) return;
    // What has been started stays, when the length or the tournament changes or new games arrive.
    const keep = plan?.day === day ? plan.tasks.filter((t) => remaining(t, repertoires).length < t.targets.length) : [];
    // Games often arrive after the day's plan was made. Until it is started, it can still make room for them.
    if (current && (keep.length > 0 || plan.tasks.some((t) => t.kind === 'missed'))) return;
    const departures = scan?.departures;
    const missed = (departures ?? []).filter((d) => {
      const rep = repertoires.find((r) => r.side === d.side);
      return d.by === 'you' && rep && !practisedSince(rep, d);
    }).length;
    const { activity, days } = training;
    // Shown to change through the day as lines are drilled, it would never be reached: it is set once.
    const goal = dailyGoal({ today: day, now: Date.now(), limit: goals!.minutes, mode: goals!.mode!, reps: repertoires, activity, practice, days, missed: Math.min(missed, 5), tournament, nudge });
    const pace = paceOf(repertoires, activity, practice, day);
    const tasks = makeTasks(repertoires, { minutes: goal.minutes, departures, gap: goal.behind ? null : gap, keep, phase, by, pace });
    if (!tasks.length || (current && tasks[0].kind !== 'missed')) return;
    const shown = shownGoal(goal, tasks.reduce((n, t) => n + t.minutes, 0), nudge);
    setPlan({ day, minutes: shown.minutes, reason: shown.reason, madeFor, tasks }, goal.able);
    // The record of training changes with every drill, but only matters when a plan is made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, current, day, madeFor, by, plan, repertoires, scan, gap]);

  const tasks = useMemo(() => (current ? plan.tasks.map((task) => ({ task, left: remaining(task, repertoires).length })) : null), [current, plan, repertoires]);
  const done = !!tasks && tasks.every((t) => t.left === 0);
  useEffect(() => {
    if (done) setPlanDone(day);
  }, [done, day]);

  if (!tasks || !plan) return null;
  const canNudge = goals?.mode === 'adaptive' ? { less: nudge !== -1 && plan.minutes > 5, more: nudge !== 1 && plan.minutes < goals.minutes } : null;
  return { minutes: plan.minutes, reason: plan.reason, tasks, canNudge };
}

export function PlanCard({ plan, due, day }: { plan: TodayPlan; due: number; day: string }) {
  const { update } = useRepertoires();
  const next = plan.tasks.find((t) => t.left > 0);
  const started = plan.tasks.some((t) => t.left < t.task.targets.length);

  const open = (task: PlanTask) => {
    if (task.kind === 'gap') {
      router.push(gapPath({ side: task.targets[0].side, nodeId: task.targets[0].id, uci: task.uci }));
      return;
    }
    if (task.kind === 'missed') {
      for (const side of ['w', 'b'] as const) {
        update(SIDE_IDS[side], (r) => {
          const todo = remaining(task, [r]).filter((t) => t.side === side);
          return bringBack(r, todo.flatMap((t) => r.nodes[t.id].children));
        });
      }
    }
    router.push(`/drill/plan?task=${task.kind}`);
  };

  const total = plan.tasks.reduce((n, t) => n + t.task.targets.length, 0);
  const left = plan.tasks.reduce((n, t) => n + t.left, 0);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <ProgressRing value={total ? (total - left) / total : 0} size={104} stroke={7}>
          {next ? (
            <>
              <Text style={styles.minutes}>{plan.minutes}</Text>
              <Text style={styles.unit}>{plan.minutes === 1 ? 'minute' : 'minutes'}</Text>
            </>
          ) : (
            <Icon name={icons.tick} size={34} color={colors.accent} />
          )}
        </ProgressRing>
        <View style={{ flex: 1, gap: space.xs }}>
          <Text style={type.title}>{next ? "Today's plan" : 'Done for today'}</Text>
          {plan.reason && next ? <Text style={type.callout}>{plan.reason}</Text> : null}
          {next && plan.canNudge && (plan.canNudge.less || plan.canNudge.more) ? (
            <View style={styles.nudges}>
              <Nudge icon={icons.minus} label="Less today" disabled={!plan.canNudge.less} onPress={() => nudgeToday(day, -1)} />
              <Nudge icon={icons.add} label="More today" disabled={!plan.canNudge.more} onPress={() => nudgeToday(day, 1)} />
            </View>
          ) : null}
        </View>
      </View>

      <View>
        {plan.tasks.map(({ task, left: todo }, i) => (
          <Pressable
            key={task.kind}
            accessibilityRole="button"
            accessibilityLabel={`${taskTitle(task)}${todo === 0 ? ', done' : ''}`}
            disabled={todo === 0}
            onPress={() => open(task)}
            style={({ pressed }) => [styles.task, pressed && { opacity: 0.6 }]}
          >
            <View style={styles.rail}>
              <View style={[styles.line, i === 0 && { backgroundColor: 'transparent' }]} />
              <View style={[styles.bullet, todo === 0 && styles.bulletDone, next?.task === task && styles.bulletNext]}>
                {todo === 0 ? <Icon name={icons.tick} size={10} color={colors.onAccent} /> : null}
              </View>
              <View style={[styles.line, i === plan.tasks.length - 1 && { backgroundColor: 'transparent' }]} />
            </View>
            <View style={styles.taskText}>
              <Text style={[styles.taskTitle, todo === 0 && { color: colors.faint }]}>{taskTitle(task)}</Text>
              {task.about && todo > 0 ? (
                <Text style={type.callout} numberOfLines={1}>
                  {task.about}
                </Text>
              ) : null}
            </View>
            {todo > 0 ? <Text style={styles.time}>{todo < task.targets.length ? `${todo} left` : `${task.minutes} min`}</Text> : null}
          </Pressable>
        ))}
      </View>

      {next ? (
        <Button title={started ? 'Continue' : 'Start'} icon={icons.play} onPress={() => open(next.task)} />
      ) : due > 0 ? (
        <Button title={`Drill the ${due} ${due === 1 ? 'line' : 'lines'} still due`} kind="secondary" onPress={() => router.push('/drill/due')} />
      ) : null}
    </Card>
  );
}

function Nudge({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.nudge, disabled && { opacity: 0.35 }, pressed && { opacity: 0.6 }]}
    >
      <Icon name={icon} size={13} color={colors.text} />
      <Text style={styles.nudgeText}>{label.split(' ')[0]}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.xl, padding: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  minutes: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  unit: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: -2 },
  nudges: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.cardAlt },
  nudgeText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  task: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 54 },
  rail: { alignSelf: 'stretch', width: 18, alignItems: 'center' },
  line: { flex: 1, width: 2, backgroundColor: colors.border },
  bullet: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  bulletNext: { borderColor: colors.accent },
  bulletDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  taskText: { flex: 1, gap: 1, paddingVertical: space.sm },
  taskTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  time: { color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
});
