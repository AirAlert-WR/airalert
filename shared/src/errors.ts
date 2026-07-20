/**
 * Provider-neutral application errors, carrying an HTTP-ish status code so
 * services can translate them into responses without leaking internals.
 */
export class AppError extends Error {
    public readonly statusCode: number;
    constructor(message: string, statusCode = 500) {
        super(message);
        this.name = this.constructor.name;
        this.statusCode = statusCode;
    }
}

export class NotFoundError extends AppError {
    constructor(message = "Resource not found") {
        super(message, 404);
    }
}

export class ValidationError extends AppError {
    constructor(message = "Invalid input") {
        super(message, 400);
    }
}

export class ForbiddenError extends AppError {
    constructor(message = "Forbidden") {
        super(message, 403);
    }
}

export class ConflictError extends AppError {
    constructor(message = "Already exists") {
        super(message, 409);
    }
}
