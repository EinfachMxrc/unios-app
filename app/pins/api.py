# SPDX-License-Identifier: AGPL-3.0-or-later
"""HTTP routes for pins. Both writes are safe to repeat."""

from fastapi import APIRouter, HTTPException
from fastapi import Path as PathParameter
from pydantic import BaseModel

from app.host.lease import HostCoordinator
from app.pins.service import PinKind, PinMissing, PinService, PinView


class PinsView(BaseModel):
    pins: list[PinView]


def pins_router(service: PinService, coordinator: HostCoordinator) -> APIRouter:
    router = APIRouter(prefix="/api/pins")

    @router.get("", response_model=PinsView)
    def list_pins():
        return {"pins": service.list()}

    @router.put("/{kind}/{object_id}", response_model=PinView)
    def pin(kind: PinKind, object_id: str = PathParameter(max_length=80)):
        coordinator.assert_writer()
        try:
            return service.pin(kind, object_id)
        except PinMissing as exc:
            raise HTTPException(404, str(exc)) from None

    @router.delete("/{kind}/{object_id}", status_code=204)
    def unpin(kind: PinKind, object_id: str = PathParameter(max_length=80)):
        coordinator.assert_writer()
        service.unpin(kind, object_id)

    return router
