import os
from contextlib import asynccontextmanager
from decimal import Decimal
from pathlib import Path as FilePath

import mysql.connector
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Path, Request
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from pydantic import BaseModel, ConfigDict, Field


load_dotenv(FilePath(__file__).with_name(".env"))


class BasicAuth(HTTPBasic):
    async def __call__(self, request: Request) -> HTTPBasicCredentials:
        try:
            return await super().__call__(request)
        except HTTPException:
            raise HTTPException(
                status_code=401,
                detail="Invalid credentials",
                headers={"WWW-Authenticate": "Basic"},
            ) from None


security = BasicAuth(scheme_name="HTTPBasic")


def connect_db():
    return mysql.connector.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ.get("DB_PORT", "3306")),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        database=os.environ["DB_NAME"],
        connection_timeout=5,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    connection = connect_db()
    try:
        with connection.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(100) NOT NULL UNIQUE,
                    password VARCHAR(255) NOT NULL
                )
            """)
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS employees (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    role VARCHAR(100) NOT NULL,
                    age INT NULL,
                    salary DECIMAL(12, 2) NULL
                )
            """)
        connection.commit()
    finally:
        connection.close()
    yield


app = FastAPI(title="Employee CRUD API", lifespan=lifespan)


def get_db():
    connection = None
    try:
        connection = connect_db()
        yield connection
    except mysql.connector.Error:
        if connection is not None:
            connection.rollback()
        raise HTTPException(status_code=503, detail="Database unavailable") from None
    finally:
        if connection is not None:
            connection.close()


def authenticate(
    credentials: HTTPBasicCredentials = Depends(security),
    connection=Depends(get_db),
):
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT id FROM users WHERE BINARY username = %s AND BINARY password = %s LIMIT 1",
            (credentials.username, credentials.password),
        )
        if cursor.fetchone() is None:
            raise HTTPException(
                status_code=401,
                detail="Invalid credentials",
                headers={"WWW-Authenticate": "Basic"},
            )


class EmployeeData(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)
    role: str = Field(min_length=1, max_length=100)
    age: int = Field(ge=1, le=120)
    salary: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class EmployeeResponse(EmployeeData):
    id: int
    age: int | None = None
    salary: Decimal | None = None


employee_api = APIRouter(prefix="/employees", dependencies=[Depends(authenticate)])


@app.get("/")
def root():
    return {"message": "Employee API is running"}


@employee_api.post("", status_code=201, response_model=EmployeeResponse)
def create_employee(employee: EmployeeData, connection=Depends(get_db)):
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO employees (name, role, age, salary) VALUES (%s, %s, %s, %s)",
            (employee.name, employee.role, employee.age, employee.salary),
        )
        employee_id = cursor.lastrowid
    connection.commit()
    return {"id": employee_id, **employee.model_dump()}


@employee_api.get("", response_model=list[EmployeeResponse])
def list_employees(connection=Depends(get_db)):
    with connection.cursor(dictionary=True) as cursor:
        cursor.execute("SELECT id, name, role, age, salary FROM employees ORDER BY id")
        return cursor.fetchall()


@employee_api.get("/{eid}", response_model=EmployeeResponse)
def get_employee(eid: int = Path(ge=1), connection=Depends(get_db)):
    with connection.cursor(dictionary=True) as cursor:
        cursor.execute("SELECT id, name, role, age, salary FROM employees WHERE id = %s", (eid,))
        employee = cursor.fetchone()
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    return employee


@employee_api.put("/{eid}", response_model=EmployeeResponse)
def update_employee(employee: EmployeeData, eid: int = Path(ge=1), connection=Depends(get_db)):
    with connection.cursor() as cursor:
        cursor.execute("SELECT id FROM employees WHERE id = %s FOR UPDATE", (eid,))
        if cursor.fetchone() is None:
            raise HTTPException(status_code=404, detail="Employee not found")
        cursor.execute(
            "UPDATE employees SET name = %s, role = %s, age = %s, salary = %s WHERE id = %s",
            (employee.name, employee.role, employee.age, employee.salary, eid),
        )
    connection.commit()
    return {"id": eid, **employee.model_dump()}


@employee_api.delete("/{eid}", status_code=204)
def delete_employee(eid: int = Path(ge=1), connection=Depends(get_db)):
    with connection.cursor() as cursor:
        cursor.execute("DELETE FROM employees WHERE id = %s", (eid,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Employee not found")
    connection.commit()


app.include_router(employee_api)