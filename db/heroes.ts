import type { Hero } from "../domain/diceGameEngine.js"
import { db } from "./db.js"

type HeroDBObject = {
    id: number,
    name: string,
    attack_power: number,
    defense_power: number,
    max_hp: number,
    image_url: string
}

export function getAllHeroes(){
    const result = db.prepare(`SELECT * from heroes`).all() as HeroDBObject[]
    const heroes: Hero[] = result.map((result) => ({
        id: result.id,
        name: result.name,
        attackPower: result.attack_power,
        defensePower: result.defense_power,
        maxHp: result.max_hp,
        imageUrl: result.image_url,
    }))
    return heroes
}