"""DSH-build: exercise SAM3 queue/cleanup without sockets, GPUs, models or external packages."""
import asyncio
import importlib.util
import queue
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch


class HTTPError(Exception):
    def __init__(self, code, message):
        self.status_code = code
        super().__init__(message)


def load_server():
    deps = {k: MagicMock() for k in ('numpy', 'torch', 'torch.multiprocessing', 'uvicorn', 'fastapi', 'PIL')}
    deps['fastapi'].HTTPException = HTTPError
    # Keep decorated functions callable without running the framework.
    for method in ('post', 'get', 'on_event'):
        getattr(deps['fastapi'].FastAPI.return_value, method).side_effect = lambda *_: lambda fn: fn
    path = Path(__file__).resolve().parents[1] / 'skills/qwen-mm-plugins-api/references/launch_sam3_server.py'
    spec = importlib.util.spec_from_file_location('sam3_reference', path)
    module = importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules, deps):
        spec.loader.exec_module(module)
    return module


class Lifecycle(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.server = load_server()
        self.queue = queue.Queue(maxsize=1)
        self.server.num_workers = 1
        self.server.request_queues = [self.queue]
        self.server.response_dict = {}
        self.server.dict_lock = threading.Lock()
        self.server._request_semaphore = asyncio.Semaphore(1)

    async def test_timeout_drops_late_result(self):
        s = self.server
        s.REQUEST_TIMEOUT_S = 0
        with self.assertRaises(HTTPError) as error:
            await s.submit_request(b'image', 'prompt', 0)
        self.assertEqual(error.exception.status_code, 504)
        req_id, *_ = self.queue.get_nowait()
        s._publish_if_pending(s.response_dict, s.dict_lock, req_id, {'large': True})
        self.assertEqual(s.response_dict, {})

    async def test_cancel_and_full_queue(self):
        s = self.server
        task = asyncio.create_task(s.submit_request(b'image', 'prompt', 0))
        await asyncio.sleep(0)
        self.assertEqual(len(s.response_dict), 1)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        self.assertEqual(s.response_dict, {})
        with self.assertRaises(HTTPError) as error:
            await s.submit_request(b'new', 'prompt', 0)
        self.assertEqual(error.exception.status_code, 503)
        self.assertEqual(s.response_dict, {})

    async def test_normal_result(self):
        s = self.server
        task = asyncio.create_task(s.submit_request(b'image', 'prompt', 0))
        await asyncio.sleep(0)
        req_id, *_ = self.queue.get_nowait()
        s._publish_if_pending(s.response_dict, s.dict_lock, req_id, {'ok': True, 'data': 'result'})
        self.assertEqual(await task, 'result')
        self.assertEqual(s.response_dict, {})


if __name__ == '__main__':
    unittest.main()
