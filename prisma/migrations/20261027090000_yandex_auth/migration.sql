-- Вход через Яндекс ID: новый провайдер OAuth-аккаунта.
-- ADD VALUE не переписывает таблицу и не блокирует чтение accounts.
ALTER TYPE "AuthProvider" ADD VALUE IF NOT EXISTS 'YANDEX';
