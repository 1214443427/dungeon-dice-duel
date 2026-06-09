export type User = {
    id: number,
    name: string,
    username: string,
    password: string,
}

export type Run = {
    id: number,
    userId: number,
    totalBattles: number,
    wins: number,
    losses: number,
    createdAt?: Date,
}