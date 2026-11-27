const {isIP} = require('node:net');

module.exports = function connection(request,response) {
  response.setHeader('Cache-Control','private, no-store');
  if (request.method !== 'GET') return response.status(405).end();
  const headers = request.headers;
  const ip = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
  const latitude = Number(headers['x-vercel-ip-latitude']);
  const longitude = Number(headers['x-vercel-ip-longitude']);
  let city = '';
  try { city = decodeURIComponent(headers['x-vercel-ip-city'] || ''); } catch {}
  const country = headers['x-vercel-ip-country'];
  response.json({
    ip:isIP(ip) ? ip : null,
    region:[city,country].filter(Boolean).join(', ') || null,
    point:Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
      ? [latitude,longitude] : null
  });
};
