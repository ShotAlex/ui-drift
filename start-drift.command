#!/bin/bash
# Двойной клик по этому файлу запускает dev-сервер Drift.
# Чтобы остановить сервер — закрой это окно Терминала (или нажми Ctrl+C).
cd "$(dirname "$0")" || exit 1

# Подхватываем типичные пути установки Node (Homebrew / nvm),
# т.к. при запуске из Finder PATH может быть урезанным.
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v npm >/dev/null 2>&1; then
  echo "Не найден npm в PATH. Открой Терминал и запусти вручную:"
  echo "  cd \"$(pwd)\" && npm run dev"
  echo
  read -r -p "Нажми Enter, чтобы закрыть…" _
  exit 1
fi

echo "Запускаю dev-сервер Drift…"
echo "Папка: $(pwd)"
echo "Останов: закрой это окно или нажми Ctrl+C."
echo
npm run dev
