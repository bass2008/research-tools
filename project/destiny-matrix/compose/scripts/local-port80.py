# Forwards http://localhost (port 80) to the local stand: VK ID accepts localhost only without a port.
import asyncio
import sys

TARGET = int(sys.argv[1]) if len(sys.argv) > 1 else 3000


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except (ConnectionError, asyncio.CancelledError):
        pass
    finally:
        writer.close()


async def handle(client_reader: asyncio.StreamReader, client_writer: asyncio.StreamWriter) -> None:
    try:
        server_reader, server_writer = await asyncio.open_connection("127.0.0.1", TARGET)
    except OSError:
        client_writer.close()
        return
    await asyncio.gather(pipe(client_reader, server_writer), pipe(server_reader, client_writer))


async def main() -> None:
    server = await asyncio.start_server(handle, "127.0.0.1", 80)
    async with server:
        await server.serve_forever()


asyncio.run(main())
