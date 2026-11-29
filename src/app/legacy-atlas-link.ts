// Old shared links open the independent SVG editor, outside the React application.
export function openSharedAtlas() {
  if (
    window.location.pathname.replace(/\/$/, '') === '/atlas' &&
    window.location.hash.startsWith('#plan=')
  ) {
    window.location.replace('/atlas/editor/' + window.location.hash);
  }
}
