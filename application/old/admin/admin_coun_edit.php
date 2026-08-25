<?php


 include('zoncon_mod_action.php');

 $vid=$_REQUEST['id2'];
  $zid=$_REQUEST['id'];
  
             $requry="select * from t_rate_details where f_venid ='$vid' AND f_rateby='Zone'";
			 $resql=mysql_query($requry);
			 $rerws=mysql_fetch_array($resql);			
			 $fiid= $rerws['f_rateid'];
  
             $zrequry="select * from t_zone_details where f_rateid ='$fiid' AND f_zone='$zid'";
			 $zresql=mysql_query($zrequry);
			 $zrerws=mysql_fetch_array($zresql);			
			 $zfiid= $zrerws['f_zoid'];
			 
			 if($_REQUEST['act']=='Active'){
   
	@extract($_POST);
	echo $delete=mysql_query("update t_zone_country set f_zo_status='Active' where f_conid =$_REQUEST[idd]");
	if($delete)
	{
	    echo $updatepri = mysql_query("update t_zone_price set f_zon_status='Active' where f_zoneid=$_REQUEST[idd]");
	
	}
	@header("location:admin_coun_edit.php?id=$_REQUEST[id2]&&id2=$_REQUEST[id1]");
	}
	
	if($_REQUEST['act']=='InActive'){
	@extract($_POST);	
	$delete=mysql_query("update t_zone_country set f_zo_status='InActive' where f_conid =$_REQUEST[idd]");
	if($delete)
	{
	    echo $updatepri = mysql_query("update t_zone_price set f_zon_status='InActive' where f_zoneid=$_REQUEST[idd]");
	
	}
	@header("location:admin_coun_edit.php?id=$_REQUEST[id2]&&id2=$_REQUEST[id1]");
	}
 
 
// $qu="select de.*,ve.*,we.* from t_dest_new AS de LEFT JOIN t_vendor_details AS ve ON de.f_vname=ve.f_vendor_id LEFT JOIN t_weight_new AS we ON de.f_did=we.f_did where de.f_did='$uid'";


 
 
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
          <table width="372" height="110" border="0" cellpadding="0" cellspacing="0">
            <tr>
              <td width="351" height="20" align="left" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="20" align="center" valign="middle" bgcolor="#EDEDED" class="formtxt"><table width="287" border="0" cellpadding="0" cellspacing="0" id="emt">
                  <tr>
                    <td width="111" height="30" align="center" valign="middle" class="tttxp">Sl no </td>
                    <td align="center" valign="middle">&nbsp;</td>
                    <td width="214" height="30" align="center" valign="middle" class="formtxt">Country</td>
                    <td width="214" height="30" align="center" valign="middle" class="formtxt">Action</td>
                    </tr>
                  <tr>
				  <?php 
				  $sqry="select * from t_zone_country where f_zoneid='$zfiid'";
				  $srk=mysql_query($sqry);
				   $rws=mysql_num_rows($srk);
				   $i=1; while($rw=mysql_fetch_array($srk))
				 {
					 ?>
                    <td height="30" align="center"  valign="middle"><?php echo $i; ?></td>
                    <td width="18" height="30" align="center"  valign="middle"><input name="wid_<?php echo $i;?>" type="hidden" id="wid_<?php echo $i;?>" size="15" value="<?php echo $rw['f_conid'];?>"></td>
                    <td height="30" align="center"  valign="middle"><input name="stuff_<?php echo $i;?>" type="text" id="stuff_<?php echo $i;?>" size="15" value="<?php echo $rw['f_zocountry'];?>"></td>
                    <td width="23" height="30"  valign="middle"><input type="hidden" name="addrow" id="addrow" value="<?php echo $rws;?>"></td>
                    <td height="30" valign="middle"><?php 
															if($rw['f_zo_status'] == "Active"){
															
															 ?>
                    <a href="admin_coun_edit.php?idd=<?php echo $rw['f_conid'];?> & id1=<?php echo $vid; ?> &
id2=<?php echo $zid;?>&amp;act=InActive&pid=<?php echo $_REQUEST['f_conid'];?>"><img src="images/new_ico/right.jpg" width="25" height="25"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
                    <?php } else{ 
					         
					?>
                    <a href="admin_coun_edit.php?idd=<?php echo $rw['f_conid'];?> & id1=<?php echo $vid; ?> &
id2=<?php echo $zid;?>&amp;act=Active&pid=<?php $_REQUEST['f_conid'];?>"><img src="images/new_ico/fals.jpg" width="25" height="25"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
                    <?php } ?></td>
                  </tr>
                    <?php $i++; }?>
              </table></td>
            </tr>
            <tr>
              <td height="20" align="right" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="20" align="left" valign="middle" bgcolor="#EDEDED" class="formtxt">&nbsp;</td>
            </tr>
            <tr>
              <td height="30" align="center" valign="middle" bgcolor="#EDEDED" class="formtxt"><input type="submit" name="zonconmodify" id="zonconmodify" value="Update" /></td>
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
