// Open-Meteo 天氣代碼的圖示與說明；河道監控頁、隊員首頁與 LINE Bot 共用（LINE 維持繁體中文）。
const riverWeatherConditions = {
  0: ['☀️', msg('river.clear')], 1: ['🌤️', msg('river.mostly_clear')], 2: ['⛅', msg('river.partly_cloudy')], 3: ['☁️', msg('river.overcast')],
  45: ['🌫️', msg('river.fog')], 48: ['🌫️', msg('river.freezing_fog')],
  51: ['🌦️', msg('river.light_drizzle')], 53: ['🌦️', msg('river.drizzle')], 55: ['🌧️', msg('river.heavy_drizzle')],
  56: ['🌧️', msg('river.light_freezing_drizzle')], 57: ['🌧️', msg('river.heavy_freezing_drizzle')],
  61: ['🌧️', msg('river.light_rain')], 63: ['🌧️', msg('river.rain')], 65: ['🌧️', msg('river.heavy_rain')],
  66: ['🌧️', msg('river.light_freezing_rain')], 67: ['🌧️', msg('river.heavy_freezing_rain')],
  71: ['🌨️', msg('river.light_snow')], 73: ['🌨️', msg('river.snow')], 75: ['🌨️', msg('river.heavy_snow')], 77: ['🌨️', msg('river.snow_grains')],
  80: ['🌦️', msg('river.light_showers')], 81: ['🌧️', msg('river.showers')], 82: ['🌧️', msg('river.heavy_showers')],
  85: ['🌨️', msg('river.light_snow_showers')], 86: ['🌨️', msg('river.heavy_snow_showers')],
  95: ['⛈️', msg('river.thunderstorm')], 96: ['⛈️', msg('river.thunderstorm_with_light_hail')], 99: ['⛈️', msg('river.thunderstorm_with_heavy_hail')],
};
