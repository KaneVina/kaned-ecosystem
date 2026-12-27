/** Failures from the vault, the server and the browser, as one sentence for a toast. */
export const problem = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Đã có lỗi xảy ra. Hãy thử lại.');
