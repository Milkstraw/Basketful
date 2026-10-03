import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { PhotoField } from './PhotoField';

const uploadMutate = vi.hoisted(() => vi.fn());
const removeMutate = vi.hoisted(() => vi.fn());

vi.mock('./images', () => ({
  useSignedImageUrl: (path: string | null) => ({
    data: path ? `https://signed/${path}` : undefined,
  }),
}));
vi.mock('./photo', () => ({
  useUploadRecipePhoto: () => ({ mutate: uploadMutate, isPending: false }),
  useRemoveRecipePhoto: () => ({ mutate: removeMutate, isPending: false }),
}));

beforeEach(() => {
  uploadMutate.mockReset();
  removeMutate.mockReset();
});

test('no photo: offers "Add photo" and no remove button', () => {
  render(<PhotoField recipeId="r1" householdId="h1" imagePath={null} />);
  expect(screen.getByRole('button', { name: /Add photo/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Remove photo/ })).toBeNull();
});

test('choosing a file uploads it with the previous path for replace', () => {
  render(<PhotoField recipeId="r1" householdId="h1" imagePath="h1/r1-old.jpg" />);
  expect(screen.getByRole('button', { name: /Replace photo/ })).toBeTruthy();

  const file = new File(['bytes'], 'photo.jpg', { type: 'image/jpeg' });
  const input = screen.getByLabelText('Replace photo') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });

  expect(uploadMutate).toHaveBeenCalledWith(
    { householdId: 'h1', recipeId: 'r1', file, previousPath: 'h1/r1-old.jpg' },
    expect.objectContaining({ onError: expect.any(Function) }),
  );
});

test('an existing photo shows a thumbnail and a remove control that clears the path', () => {
  const { container } = render(
    <PhotoField recipeId="r1" householdId="h1" imagePath="h1/r1-old.jpg" />,
  );
  expect(container.querySelector('img')?.src).toBe('https://signed/h1/r1-old.jpg');

  fireEvent.click(screen.getByRole('button', { name: /Remove photo/ }));
  expect(removeMutate).toHaveBeenCalledWith(
    'h1/r1-old.jpg',
    expect.objectContaining({ onError: expect.any(Function) }),
  );
});

test('the picker offers the photo library and files, not only the camera', () => {
  render(<PhotoField recipeId="r1" householdId="h1" imagePath={null} />);
  const input = screen.getByLabelText('Add photo') as HTMLInputElement;
  expect(input.accept).toBe('image/*');
  expect(input.hasAttribute('capture')).toBe(false);
});
