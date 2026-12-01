package com.example.board.mapper;

import com.example.board.domain.User;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface UserMapper {
    //유저 검색
    User findByUsername(@Param("username") String username);

    User findByRefreshToken(@Param("refreshToken") String refreshToken);
    //유저 확인
    boolean existsByUsername(@Param("username") String username);

    int insert(User user);

    void updateRefreshToken(@Param("username") String username, @Param("refreshToken") String refreshToken);

    int rotateRefreshToken(@Param("username") String username,
                           @Param("oldRefreshToken") String oldRefreshToken,
                           @Param("newRefreshToken") String newRefreshToken);
}

