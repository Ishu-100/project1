from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.database import get_db
from app.models.user import User
from app.schemas.auth import UserResponse, UserRoleUpdateRequest

router = APIRouter(prefix="/users", tags=["Users (Admin)"])


@router.get("", response_model=list[UserResponse])
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[User]:
    """List all registered users. Restricted to administrators."""
    return list(db.scalars(select(User).order_by(User.created_at.asc())).all())


@router.patch("/{user_id}/role", response_model=UserResponse)
def update_user_role(
    user_id: UUID,
    payload: UserRoleUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Update a user's role. Restricted to administrators."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    if user.id == admin_user.id and payload.role != admin_user.role:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot downgrade their own role",
        )

    user.role = payload.role
    db.commit()
    db.refresh(user)
    return user
