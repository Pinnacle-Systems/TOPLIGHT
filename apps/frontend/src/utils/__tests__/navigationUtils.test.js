const { filterAllowedCards } = require('../navigationUtils');

const cards = [
  { action: 'onduty' },
  { action: 'attendance_approval' },
  { action: 'masters' },
];

describe('filterAllowedCards', () => {
  test('shows only assigned cards to an admin when Role On Page entries are selected', () => {
    const allowed = filterAllowedCards(
      cards,
      [{ link: 'attendance_approval', isdefault: 1 }],
      true,
    );

    expect(allowed).toEqual([{ action: 'attendance_approval' }]);
  });

  test('keeps all cards for an admin with no selected Role On Page entries', () => {
    expect(filterAllowedCards(cards, [], true)).toEqual(cards);
  });

  test('keeps non-admin card filtering unchanged', () => {
    const allowed = filterAllowedCards(
      cards,
      [{ link: 'onduty', isdefault: 1 }],
      false,
    );

    expect(allowed).toEqual([{ action: 'onduty' }]);
  });
});
