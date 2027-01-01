// The octopus at the bottom right of Study and AI Insights, with what it opens:
// the "How can I help?" sheet, the Focus Coach and, on Study, the list of courses.
import React, { useRef, useState } from 'react';
import { Platform, Pressable } from 'react-native';
import type { NavProps } from '../App';
import { AssistantMark, Card, Icon, LetterTile, Row, subjectColor } from '../ui';
import { useResponsive } from '../utils/responsive';
import { hLight } from '../utils/haptics';
import AssistantChooserSheet, { type AssistantKind } from './AssistantChooserSheet';
import BottomSheet from './BottomSheet';
import FocusCoachSheet from './FocusCoachSheet';

/**
 * `onAddCourse`: this is the Study screen, so "Your courses" goes one step further than
 * opening Study: to the course, to a list when there are more, or to adding the first one.
 */
export default function AssistantButton({ nav, onAddCourse }: { nav: NavProps; onAddCourse?: () => void }) {
  const courses = nav.user.categories ?? [];
  const { sidePadding } = useResponsive();
  const [chooserOpen, setChooserOpen] = useState(false);
  const [coachOpen,   setCoachOpen]   = useState(false);
  const [coursesOpen, setCoursesOpen] = useState(false);

  // What was picked opens once the chooser has gone. Only the first tap counts.
  const picked = useRef<AssistantKind | null>(null);

  const openPicked = () => {
    const kind = picked.current;
    picked.current = null;
    if (kind === 'coach') setCoachOpen(true);
    else if (kind === 'assistant') nav.navigate('Assistant');
    else if (kind === 'subjects') openCourses();
  };
  const openCourses = () => {
    if (!onAddCourse) nav.navigate('Study');
    else if (courses.length === 0) onAddCourse();
    else if (courses.length === 1) nav.navigate('Course', { courseId: courses[0].id });
    else { pickedCourse.current = null; setCoursesOpen(true); }
  };

  // The same for a course in the list.
  const pickedCourse = useRef<string | null>(null);
  const openPickedCourse = () => {
    const id = pickedCourse.current;
    pickedCourse.current = null;
    if (id) nav.navigate('Course', { courseId: id });
  };
  const pickCourse = (id: string) => {
    if (pickedCourse.current) return;
    hLight();
    pickedCourse.current = id;
    setCoursesOpen(false);
    if (Platform.OS !== 'ios') openPickedCourse();
  };
  const pick = (kind: AssistantKind) => {
    if (picked.current) return;
    hLight();
    picked.current = kind;
    setChooserOpen(false);
    if (Platform.OS !== 'ios') openPicked();   // only iOS says when a sheet has closed
  };

  return (
    <>
      <Pressable
        style={({ pressed }) => ({
          position: 'absolute', right: 14 + sidePadding, bottom: 104, width: 90, height: 90, opacity: pressed ? 0.8 : 1,
        })}
        onPress={() => { hLight(); picked.current = null; setChooserOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel="Ask the Anchor assistant"
      >
        <AssistantMark size={90} />
      </Pressable>

      <AssistantChooserSheet visible={chooserOpen} onClose={() => setChooserOpen(false)} onPick={pick} onDismiss={openPicked} />

      <BottomSheet visible={coursesOpen} onClose={() => setCoursesOpen(false)} onDismiss={openPickedCourse} title="Your courses">
        <Card>
          {courses.map((course, i) => (
            <Row
              key={course.id}
              first={i === 0}
              lead={<LetterTile letter={course.name} color={subjectColor(course.id, courses)} />}
              title={course.name}
              end={<Icon name="next" size={16} />}
              onPress={() => pickCourse(course.id)}
            />
          ))}
        </Card>
      </BottomSheet>

      {/* The conversation stays while this screen is open; reopening continues it. */}
      <FocusCoachSheet visible={coachOpen} onClose={() => setCoachOpen(false)} token={nav.token} />
    </>
  );
}
