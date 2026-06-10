import type { Request, Response } from "express"
import { createNewUser, findExistingUserByUsername } from "../db/auth.js"
import bcrypt from "bcryptjs"

export async function registerUser(req: Request<unknown, unknown, 
    {
        username: string,
        password: string,
        name: string
    }
    >, res: Response<{message:string}|{error:string}>){
    const {username, password, name} = req.body
    if(username && password && name){
        const usernameRegex = /^[A-Za-z0-9_-]{1,20}$/
        if(!usernameRegex.test(username)){
            return res.status(400).json({ "error": "Username must be 1–20 characters, using letters, numbers, _ or -." })
        }
        const hashedPassword = await bcrypt.hash(password, 10)
        const result = createNewUser(username, name, hashedPassword)
        if(result.success){
            req.session.userId = result.userId
            req.session.isGuest = false;
            return res.status(201).json({ "message": "User registered" })
        }else if (result.message === "Username already in use."){
            return res.status(400).json({"error": "Username already in use." })
        }else{
            return res.status(500).json({ "error": "Registration failed. Please try again." })
        }
    }else{
        res.status(400).json({ "error": "All fields are required." })
    }
}

export async function loginUser(req: Request<unknown, unknown, 
    {
        username: string,
        password: string,
    }
    >, res: Response<{ "message": string}|{ "error": string }>){
    const session = req.session
    if(session.userId && !session.isGuest){
        return res.status(400).json({ "error": "Already logged in" })
    }
    const {username, password} = req.body
    if(username && password){
        const result = findExistingUserByUsername(username)
        if(result.success){
            const matchingPassword = await bcrypt.compare(password, result.data.password)
            if(matchingPassword){
                session.userId = result.data.id
                req.session.isGuest = false;
                return res.json({ "message": "Logged in" })
            }else{
                return res.status(401).json({ "error": "Invalid credentials" })
            }
        }else{
            if(result.message === "Username not found"){
                return res.status(401).json({ "error": "Invalid credentials" })
            }else{
                return res.status(500).json({ "error": "Login failed. Please try again." })
            }
        }
    }
    return res.status(400).json({ "error": "All fields are required" })
}

export function logoutUser(req: Request, res: Response) {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                message: "Failed to logout"
            })
        }

        return res.json({message: "Logged out"})
    })
}

