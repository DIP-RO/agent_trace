"""Dependency-free bridges for popular model, tool and workflow conventions.

Adapters intentionally use duck typing: LangChain, LlamaIndex, OpenAI,
Anthropic, CrewAI, AutoGen, PydanticAI, Haystack, DSPy and custom callables can
all be wrapped without installing an integration-specific extra.
"""

import inspect
from functools import wraps
from time import perf_counter

_METHODS = {
    "model": ("ainvoke", "invoke", "complete", "generate", "predict", "run", "call"),
    "tool": ("ainvoke", "invoke", "run", "execute", "call"),
    "workflow": ("ainvoke", "invoke", "run", "execute", "call", "stream"),
    "generic": ("ainvoke", "invoke", "run", "execute", "complete", "generate", "predict", "call"),
}


def _callable(target, method=None, kind="generic"):
    if callable(target):
        return target
    names = (method,) if method else _METHODS.get(kind, _METHODS["generic"])
    for name in names:
        candidate = getattr(target, name, None)
        if callable(candidate):
            return candidate
    raise TypeError("Expected a callable target (" + ", ".join(names) + ")")


def wrap(trace, target, *, input, method=None, kind="generic", on_result=None):
    """Wrap a callable/object and record a decision before every invocation.

    ``input`` is either a decision dictionary or ``(value, args) -> dictionary``.
    The wrapped call keeps its normal sync/async return type and propagates
    failures unchanged. ``on_result`` receives ``id``, ``result`` and
    ``duration_ms`` after successful completion.
    """
    if not hasattr(trace, "record"):
        raise TypeError("Expected an AgentTrace")
    call = _callable(target, method, kind)

    def make_input(value, args):
        data = input(value, args) if callable(input) else input
        if not isinstance(data, dict):
            raise TypeError("Integration input must be a dictionary or input function")
        return data

    @wraps(call)
    def wrapped(*args, **kwargs):
        key = trace.record(make_input(args[0] if args else None, args))
        started = perf_counter()
        result = call(*args, **kwargs)

        def finish(value):
            if on_result is not None:
                on_result({"id": key, "result": value, "duration_ms": (perf_counter() - started) * 1000})
            return value

        if inspect.isawaitable(result):
            async def awaited():
                return finish(await result)
            return awaited()
        return finish(result)

    return wrapped


def wrap_model(trace, model, **kwargs):
    return wrap(trace, model, kind="model", **kwargs)


def wrap_tool(trace, tool, **kwargs):
    return wrap(trace, tool, kind="tool", **kwargs)


def wrap_workflow(trace, workflow, **kwargs):
    return wrap(trace, workflow, kind="workflow", **kwargs)
