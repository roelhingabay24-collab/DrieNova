import { describe, expect, it } from 'vitest';
import { courseError, moveChapter, moveLesson, placeLesson, titleFromFile } from '@/features/admin/courseOutline';

const outline = [{ id: 'A', lessons: ['1', '2'] }, { id: 'B', lessons: ['3'] }, { id: 'C', lessons: [] }];
const text = (o: ReturnType<typeof moveLesson>) => o?.map((c) => `${c.id}:${c.lessons.join('')}`).join(' ');

describe('course order', () => {
  it('places a lesson at the selected position without moving unrelated lessons across chapters', () => {
    expect(text(placeLesson(outline, '1', '2'))).toBe('A:21 B:3 C:');
    expect(text(placeLesson(outline, '1', '3'))).toBe('A:2 B:31 C:');
    expect(text(placeLesson(outline, '3', '1'))).toBe('A:312 B: C:');
    expect(placeLesson(outline, 'intro', '2')).toBeNull();
    expect(placeLesson(outline, '2', 'gone')).toBeNull();
    expect(placeLesson(outline, '2', '2')).toBeNull();
    expect(text(outline)).toBe('A:12 B:3 C:');
  });
  it('moves a chapter with its lessons and stops at both ends', () => {
    expect(text(moveChapter(outline, 'A', 1))).toBe('B:3 A:12 C:');
    expect(moveChapter(outline, 'A', -1)).toBeNull();
    expect(moveChapter(outline, 'C', 1)).toBeNull();
  });
  it('moves a lesson inside its chapter, then into the next one', () => {
    expect(text(moveLesson(outline, '1', 1))).toBe('A:21 B:3 C:');
    expect(text(moveLesson(outline, '2', 1))).toBe('A:1 B:23 C:');
    expect(text(moveLesson(outline, '3', -1))).toBe('A:123 B: C:');
    expect(text(moveLesson(outline, '3', 1))).toBe('A:12 B: C:3');
    expect(moveLesson(outline, '1', -1)).toBeNull();
    expect(moveLesson(outline, 'gone', 1)).toBeNull();
  });
});

it('suggests a title from a file name', () => {
  expect(titleFromFile('01_what-is-risk.mp4')).toBe('What is risk');
  expect(titleFromFile('3 candles.webm')).toBe('Candles');
  expect(titleFromFile('.mp4')).toBe('');
});

it('explains the editor’s own errors only', () => {
  expect(courseError({ message: 'intro_exists' })).toMatch(/already has an introduction/);
  expect(courseError({ message: 'network down' })).toBeNull();
});
