<?php

 include('agree_counrate_mod_action.php');

  $vid=$_REQUEST['id2'];
  $cid=$_REQUEST['id'];
  $coid=$_REQUEST['id3'];
           $agqry="select * from t_agrecon_details where f_com_name ='$cid' AND f_ven_nam='$vid'  AND f_con_nam='$coid'";
			$agqr=mysql_query($agqry);
			$agrow=mysql_fetch_array($agqr);
			$agid=$agrow['f_agcid'];	


 
 
?>


<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
<link href="styles.css" rel="stylesheet" type="text/css" />

<body>

<table width="686" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td width="686" align="center" valign="top">&nbsp;</td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="686" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="632" align="center" valign="middle" class="tbtopbg"><span class="tttxt">Vendor Rate Detail Edit</span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form id="form1" name="form1" method="post" action="">
          <table width="456" height="110" border="0" cellpadding="0" cellspacing="0">
            <tr>
              <td width="351" height="20" align="left" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="20" align="center" valign="middle" bgcolor="#EDEDED" class="formtxt"><table width="426" border="0" cellpadding="0" cellspacing="0" id="emt">
                  <tr>
                    <td width="107" height="30" class="tttxp">Sl no </td>
                    <td>&nbsp;</td>
                    <td align="center" valign="middle" class="formtxt">Package</td>
                    <td width="90" class="tttxp">Weight</td>
                    <td width="97" height="30" class="tttxp">Rate</td>
                  </tr>
                  <tr>
				  <?php 
				  $sqry="select * from t_agree_conprice where f_conid='$agid'";
				  $srk=mysql_query($sqry);
				   $rws=mysql_num_rows($srk);
				   $i=1; while($rw=mysql_fetch_array($srk))
				 {
					 ?>
                    <td height="30" align="center"  valign="middle"><?php echo $i; ?></td>
                    <td width="17" height="30"  valign="middle"><input name="wid_<?php echo $i;?>" type="hidden" id="wid_<?php echo $i;?>" size="15" value="<?php echo $rw['f_acid'];?>"></td>
                    <td width="90"  valign="middle"><input name="stuff_<?php echo $i;?>" type="text" id="stuff_<?php echo $i;?>" size="15" value="<?php echo $rw['f_packtyp'];?>"></td>
                    <td height="30"  valign="middle"><input name="weit_<?php echo $i;?>" type="text" id="weit_<?php echo $i;?>" size="15" value="<?php echo $rw['f_weight'];?>"></td>
                    <td height="30" valign="middle"><input name="rate_<?php echo $i;?>" type="text" id="rate_<?php echo $i;?>" size="15" value="<?php echo $rw['f_rate'];?>"></td>
                    <td width="25" height="30"  valign="middle"><input type="hidden" name="addrow" id="addrow" value="<?php echo $rws;?>"></td>
                  </tr>
                    <?php 
					$i++; 
					}
					?>
              </table></td>
            </tr>
            <tr>
              <td height="20" align="right" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="20" align="left" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" align="center" valign="middle" bgcolor="#EDEDED" class="formtxt"><input type="submit" name="modiconprice" id="modiconprice" value="Update" /></td>
            </tr>
          </table>
        </form>
          </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg"><?php echo $res;?></td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top">&nbsp;</td>
  </tr>
</table>
</body>
</html>
