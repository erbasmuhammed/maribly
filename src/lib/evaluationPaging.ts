/** Deterministically ordered queries must be provided by the caller. Never hide a page error. */
export async function evaluationPages<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>, pageSize = 1000): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Evaluation query returned no data");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}
