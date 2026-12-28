const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

function isExpoPushToken(token) {
  return (
    typeof token === 'string' &&
    token.length <= 512 &&
    /^Expo(?:nent)?PushToken\[[^\]\r\n]+\]$/.test(token)
  );
}

async function sendExpoPushNotifications(messages) {
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
  });

  if (!response.ok) {
    throw new Error(`Expo push service returned HTTP ${response.status}`);
  }

  const result = await response.json();
  if (!Array.isArray(result.data)) {
    throw new Error('Expo push service returned an invalid ticket response');
  }
  return result.data;
}

module.exports = { isExpoPushToken, sendExpoPushNotifications };
