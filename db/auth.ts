import type { User } from "../lib/type.js";
import { db } from "./db.js";

type CreateNewUserResult = {
    success: true,
    userId: number,
}|{
    success: false,
    message: string
}

export const createNewUser = (username:string, fullname: string, password: string):CreateNewUserResult => {
    const query = db.prepare(`
        SELECT * FROM users WHERE username = ?
        `)
    
    const result = query.get(username)

    if(result != null){
        return({
            success: false,
            message: "Username already in use."
        })
    }
    
    const insert = db.prepare(`
        INSERT INTO users 
        (full_name, username, password)
        VALUES
        (?, ?, ?)
        `)
    try{
        const result = insert.run([fullname, username, password])
        if(result.changes === 0){
            return({
                success: false,
                message: "User creation failed."
            })
        }
        return({
            success: true,
            userId: Number(result.lastInsertRowid)
        })
    }catch(error){
        console.error(error)
        return({
            success: false,
            message: "Internal DB error."
        })
    }
}

type FindUserResult = {
    success: true,
    data: User,
}|{
    success: false,
    message: string
}


export const findExistingUser = (id:number): FindUserResult => {
    const query = db.prepare(`
        SELECT * FROM users WHERE id = ?
        `)

     try{
        const result = query.get(id)
        if(result){
            return({
                success: true,
                data: result as User
            })
        }
        return({
            success: false,
            message: "User not found"
        })

    }catch(error){
        console.error(error)
        return({
            success: false,
            message: "Internal DB error."
        })
    }
}

export const findExistingUserByUsername = (username: string): FindUserResult => {
    const query = db.prepare(`
        SELECT * FROM users WHERE username = ?
        `)

     try{
        const result = query.get(username)
        if(result){
            return({
                success: true,
                data: result as User
            })
        }
        return({
            success: false,
            message: "Username not found"
        })

    }catch(error){
        console.error(error)
        return({
            success: false,
            message: "Internal DB error."
        })
    }
}