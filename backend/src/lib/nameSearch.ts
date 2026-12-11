// A typed name search over citizens: every word must be in the given, middle
// or family name, in any order. "Antonio Foronda", "Foronda, Antonio" and
// "Antonio Rabang Foronda" all find ANTONIO RABANG FORONDA.
export function nameWhere(term: string) {
  return {
    AND: term.split(/[\s,]+/).filter(Boolean).slice(0, 6).map((word) => ({
      OR: [
        { personLname: { contains: word, mode: 'insensitive' as const } },
        { personFname: { contains: word, mode: 'insensitive' as const } },
        { personMname: { contains: word, mode: 'insensitive' as const } },
      ],
    })),
  };
}
