'use strict';

function startRiverWeather(container) {
  const panels = [...container.querySelectorAll('[data-weather-lat][data-weather-lon]')];
  if (!panels.length) return;

  const refreshPeriod = 15 * 60 * 1000;
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: panels.map(panel => panel.dataset.weatherLat).join(','),
    longitude: panels.map(panel => panel.dataset.weatherLon).join(','),
    current: 'weather_code,temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,is_day',
    hourly: 'precipitation_probability',
    timezone: 'Asia/Taipei',
    past_hours: '1',
    forecast_hours: '2',
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
  });

  const states = panels.map(panel => ({ panel, time: '' }));
  let lastAttempt = -Infinity;
  let timer;
  let inFlight;
  let active = true;

  const number = (value, unit) => Number.isFinite(value) ? value + unit : '—';

  function rainPeriod(hourly, time) {
    // Open-Meteo assigns each probability to the hour ending at its timestamp.
    // Interpret the Taipei wall clock as UTC only for arithmetic across midnight.
    const start = Date.parse(time.slice(0, 13) + ':00Z');
    const end = new Date(start + 3600000).toISOString().slice(0, 16);
    const index = hourly?.time?.indexOf(end) ?? -1;
    return {
      label: t('river.chance_rain_forecast_time_00_end', { time: time.slice(11, 13), end: end.slice(11, 16) }),
      probability: index < 0 ? undefined : hourly.precipitation_probability?.[index],
    };
  }

  function showStatus(state, failed) {
    const status = state.panel.querySelector('[data-weather-status]');
    const date = state.time ? t('river.time_taiwan_time', { time: state.time.replace('T', ' ') }) : '';
    status.textContent = date
      ? t('river.model_data_time_date', { date }) + (failed ? ' ' + t('river.update_failed_showing_last_data') : '')
      : t('river.weather_isnt_available_right_now');
  }

  function render(state, forecast) {
    const current = forecast?.current;
    const time = current?.time;
    if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time) ||
      !Number.isFinite(Date.parse(time + '+08:00'))) {
      showStatus(state, true);
      return;
    }
    const { panel } = state;
    const [icon, description] = riverWeatherConditions[current.weather_code] ?? ['','—'];
    const rain = rainPeriod(forecast.hourly, time);
    const field = (name, value) => { panel.querySelector('[data-weather-' + name + ']').textContent = value; };
    field('icon', current.is_day === 0 && [0,1].includes(current.weather_code) ? '🌙' : icon);
    field('description', description);
    field('temp', number(current.temperature_2m, ' °C'));
    field('feels', number(current.apparent_temperature, ' °C'));
    field('rain-label', rain.label);
    field('rain', number(rain.probability, '%'));
    field('wind', number(current.wind_speed_10m, ' km/h'));
    field('gust', number(current.wind_gusts_10m, ' km/h'));
    state.time = time;
    panel.querySelector('.river-weather-now').hidden = false;
    panel.querySelector('.river-weather-details').hidden = false;
    showStatus(state, false);
  }

  function schedule() {
    clearTimeout(timer);
    if (!active || document.hidden || inFlight) return;
    const remaining = refreshPeriod - (Date.now() - lastAttempt);
    if (remaining > 0) timer = setTimeout(schedule, remaining);
    else void refresh();
  }

  async function refresh() {
    const controller = new AbortController();
    inFlight = controller;
    lastAttempt = Date.now();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Weather request failed');
      const data = await response.json();
      const forecasts = Array.isArray(data) ? data : [data];
      if (forecasts.length !== states.length) throw new Error('Unexpected number of weather locations');
      if (!active || controller.signal.aborted) return;
      // The request and returned locations use the same order. Never match rounded model grid coordinates.
      states.forEach((state, index) => {
        const forecast = forecasts[index];
        if (forecast?.location_id !== undefined && forecast.location_id !== index) showStatus(state, true);
        else render(state, forecast);
      });
    } catch {
      if (active) states.forEach(state => showStatus(state, true));
    } finally {
      clearTimeout(timeout);
      inFlight = undefined;
      schedule();
    }
  }

  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('pagehide', () => {
    active = false;
    clearTimeout(timer);
    inFlight?.abort();
  });
  window.addEventListener('pageshow', () => {
    active = true;
    schedule();
  });
  schedule();
}
