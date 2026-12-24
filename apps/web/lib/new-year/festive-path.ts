/**
 * Где оформление движется: главная и разделы-списки. На страницах, где читают
 * или решают (конспект, лаба, квиз, проверка C++, песочница), снега и гирлянды нет.
 */
const FESTIVE = new Set([
  "/",
  "/subjects",
  "/labs",
  "/notes",
  "/calendar",
  "/practice",
  "/grades",
  "/p",
  "/me",
  "/login",
]);

export function isFestivePath(pathname: string): boolean {
  return FESTIVE.has(pathname);
}
