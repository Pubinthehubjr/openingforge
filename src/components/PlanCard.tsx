import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { gapPath, useNextGap } from '../book/useNextGap';
import { PLAN_MINUTES } from '../lib/activity';
import { bringBack } from '../lib/gameScan';
import { useGames, useScan } from '../lib/gamesService';
import { SIDE_IDS } from '../lib/groups';
import { PlanTask, makeTasks, remaining, taskTitle } from '../lib/plan';
import { dayKey } from '../lib/practice';
import { endOf, phaseOf } from '../lib/tournament';
import { useRepertoires } from '../lib/store';
import { setGoals, setPlan, useTraining } from '../lib/trainingService';
import { colors, radius, space, type } from '../theme';
import { Button, Card, Icon, icons } from './ui';

export interface TodayPlan {
  tasks: { task: PlanTask; left: number }[];
  minutes: number;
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
  const minutes = training?.goals.minutes;
  const ready = !!training && loaded && games.loaded && gap !== undefined;
  const tournament = training?.tournament ?? null;
  const phase = phaseOf(tournament, day);
  const by = tournament && phase ? endOf(tournament.day) : undefined;
  const current = !!plan && plan.day === day && plan.minutes === minutes && (plan.phase ?? null) === phase;

  useEffect(() => {
    if (!ready || !minutes) return;
    // What has been started stays, when the length or the tournament changes or new games arrive.
    const keep = plan?.day === day ? plan.tasks.filter((t) => remaining(t, repertoires).length < t.targets.length) : [];
    // Games often arrive after the day's plan was made. Until it is started, it can still make room for them.
    if (current && (keep.length > 0 || plan.tasks.some((t) => t.kind === 'missed'))) return;
    const tasks = makeTasks(repertoires, { minutes, departures: scan?.departures, gap, keep, phase, by });
    if (tasks.length && (!current || tasks[0].kind === 'missed')) setPlan({ day, minutes, phase, tasks });
  }, [ready, current, day, minutes, phase, by, plan, repertoires, scan, gap]);

  return useMemo(
    () => (current ? { minutes: plan.minutes, tasks: plan.tasks.map((task) => ({ task, left: remaining(task, repertoires).length })) } : null),
    [current, plan, repertoires],
  );
}

export function PlanCard({ plan, due }: { plan: TodayPlan; due: number }) {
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

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Text style={[type.caption, { flex: 1 }]}>Today's plan</Text>
        <View style={styles.lengths}>
          {PLAN_MINUTES.map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: m === plan.minutes }}
              accessibilityLabel={`${m} minutes`}
              hitSlop={6}
              onPress={() => setGoals({ minutes: m })}
              style={[styles.length, m === plan.minutes && styles.lengthOn]}
            >
              <Text style={[styles.lengthText, m === plan.minutes && { color: colors.accent }]}>{m} min</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {plan.tasks.map(({ task, left }) => (
        <Pressable
          key={task.kind}
          accessibilityRole="button"
          accessibilityLabel={`${taskTitle(task)}${left === 0 ? ', done' : ''}`}
          disabled={left === 0}
          onPress={() => open(task)}
          style={({ pressed }) => [styles.task, pressed && { opacity: 0.7 }]}
        >
          {left === 0 ? <Icon name={icons.check} size={24} color={colors.good} /> : <View style={styles.circle} />}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.headline, left === 0 && styles.done]}>{taskTitle(task)}</Text>
            {left > 0 ? (
              <Text style={type.callout}>
                {[task.about, left < task.targets.length ? `${left} left` : `about ${task.minutes} min`].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
          </View>
          {left > 0 ? <Icon name={icons.chevron} size={13} color={colors.faint} /> : null}
        </Pressable>
      ))}

      {next ? (
        <Button title={started ? 'Continue' : 'Start'} icon={icons.play} onPress={() => open(next.task)} />
      ) : (
        <Text style={[type.headline, { color: colors.good }]}>Done for today</Text>
      )}
      {!next && due > 0 ? (
        <Button title={`Drill the ${due} ${due === 1 ? 'line' : 'lines'} still due`} kind="secondary" onPress={() => router.push('/drill/due')} />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.lg, padding: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lengths: { flexDirection: 'row', gap: space.xs },
  length: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: radius.pill, backgroundColor: colors.cardAlt },
  lengthOn: { backgroundColor: colors.accentSoft },
  lengthText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  task: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.faint, margin: 1 },
  done: { color: colors.muted, textDecorationLine: 'line-through' },
});
