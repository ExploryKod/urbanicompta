/** The card that really draws, as the driver names it. */
export function cardInUse() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'aucune : la 3D ne peut pas s’afficher';
  const details = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(details ? details.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
