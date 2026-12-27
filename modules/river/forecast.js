// 指定日期的簡要預報：隊員首頁的下一次練習（瀏覽器）與 AI 工具的練習天氣（伺服器）使用。來源與河道監控頁相同（Open-Meteo），只查一個地點、一天，不定時更新。
// 有起訖時間時取該時段，否則取全天。查不到或超出預報範圍時回傳 null。
async function riverDayForecast({ latitude, longitude }, date, starts = null, ends = null) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({ latitude, longitude, timezone: 'Asia/Taipei', start_date: date, end_date: date, temperature_unit: 'celsius', wind_speed_unit: 'kmh',
    ...(starts ? { hourly: 'weather_code,temperature_2m,precipitation_probability,wind_gusts_10m' } : { daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max' }) });
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit' });
  if (!response.ok) throw new Error('Weather request failed');
  const { hourly, daily } = await response.json();
  const pick = (values, test) => (values ?? []).filter((value, index) => Number.isFinite(value) && test(index));
  let codes, temperatures, rain, gusts;
  if (starts) {
    const minutes = text => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
    const at = index => minutes(hourly.time[index].slice(11));
    const [from, to] = [minutes(starts), minutes(ends)];
    const during = index => at(index) > from - 60 && at(index) < to + 60;
    // 降雨機率與陣風是「到該整點為止的前一小時」。
    const ending = index => at(index) > from && at(index) < to + 60;
    [codes, temperatures, rain, gusts] = [pick(hourly?.weather_code, during), pick(hourly?.temperature_2m, during), pick(hourly?.precipitation_probability, ending), pick(hourly?.wind_gusts_10m, ending)];
  } else {
    const all = () => true;
    [codes, temperatures, rain, gusts] = [pick(daily?.weather_code, all), [...pick(daily?.temperature_2m_min, all), ...pick(daily?.temperature_2m_max, all)], pick(daily?.precipitation_probability_max, all), pick(daily?.wind_gusts_10m_max, all)];
  }
  if (!codes.length || !temperatures.length) return null;
  // 時段內取較明顯的天氣（代碼較大者），避免只看到開始時的晴天。
  const [icon, description] = riverWeatherConditions[Math.max(...codes)] ?? ['', '—'];
  const [low, high] = [Math.round(Math.min(...temperatures)), Math.round(Math.max(...temperatures))];
  return { icon, description, temperature: low === high ? low + ' °C' : low + '–' + high + ' °C', rain: rain.length ? Math.round(Math.max(...rain)) : null, gust: gusts.length ? Math.round(Math.max(...gusts)) : null };
}
