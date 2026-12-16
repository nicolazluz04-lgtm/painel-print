// Localização do aparelho (celular da equipe SOS ou de quem abre o chamado).
// Só é usada quando a pessoa toca no botão; o navegador pede autorização.
export function minhaLocalizacao(): Promise<{ lat: number; lng: number; precisao: number }> {
  return new Promise((ok, erro) => {
    if (!navigator.geolocation) return erro(new Error("Este navegador não informa a localização."));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), precisao: Math.round(p.coords.accuracy) }),
      (e) => erro(new Error(e.code === 1 ? "Permissão de localização negada no navegador." : "Não foi possível obter a localização.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

export function coordenadaValida(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}
