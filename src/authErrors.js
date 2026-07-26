// Shared Supabase auth error copy for AuthGate and PasswordReset.
export const authError = (error) => {
  const message = String(error?.message || '');
  if (/already registered|already been registered/i.test(message)) return 'Этот email уже зарегистрирован. Войдите в аккаунт.';
  if (/invalid login credentials/i.test(message)) return 'Неверный email или пароль.';
  if (/email not confirmed/i.test(message)) return 'Подтвердите email по ссылке из письма, затем войдите снова.';
  if (/should be different from the old password/i.test(message)) return 'Новый пароль должен отличаться от старого.';
  if (/password should be at least|password is too short|weak.?password/i.test(message)) return 'Пароль слишком короткий. Минимум 6 символов.';
  if (/pwned|compromised/i.test(message)) return 'Этот пароль встречается в утечках. Выберите другой.';
  if (/auth session missing|session_not_found|jwt expired|invalid claim/i.test(message)) return 'Ссылка для восстановления устарела. Запросите новую.';
  if (/for security purposes|rate limit|too many requests/i.test(message)) return 'Слишком много попыток. Подождите минуту и повторите.';
  if (/fetch|network|failed to fetch/i.test(message)) return 'Нет соединения с Supabase. Проверьте интернет и попробуйте ещё раз.';
  return message || 'Не удалось выполнить действие. Попробуйте ещё раз.';
};

// Errors Supabase appends to the redirect URL when a recovery link is dead.
export const linkErrorMessage = (linkError) => {
  const code = String(linkError?.code || '');
  const description = String(linkError?.description || '').replace(/\+/g, ' ');
  if (/otp_expired|expired/i.test(code + description)) return 'Ссылка для восстановления истекла. Запросите новую.';
  if (/access_denied|invalid/i.test(code + description)) return 'Ссылка недействительна или уже использована. Запросите новую.';
  return description || 'Ссылка для восстановления не сработала. Запросите новую.';
};
