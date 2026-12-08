import { forward } from "../_lib/upstream";

export const dynamic = "force-dynamic";

// Анонимные идентификаторы нужны онлайн-счётчику. Если httpOnly-сессия есть, BFF также передаёт её:
// API свяжет пульс с user_id и пакетом раз в полчаса обновит последнее появление и страну визита, но гостю
// вход не требуется. source передаёт API адрес посетителя: без него страна была бы страной BFF.
export const POST = async (req: Request) => {
  const body = await req.json().catch(() => ({}));
  return forward("/pulse", {
    method: "POST",
    body,
    agent: req.headers.get("user-agent"),
    optionalAuth: true,
    source: req,
  });
};
